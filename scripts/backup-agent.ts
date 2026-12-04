import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
} from "node:crypto";
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, statfs, copyFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = resolve(process.env.BACKUP_ROOT ?? "/tmp/hau-soc-backups");
const project = process.env.BACKUP_PROJECT ?? "hau-soc-badging";
const drillProject = process.env.BACKUP_DRILL_PROJECT ?? "hau-soc-badging-drill";
const passphraseFile = process.env.BACKUP_PASSPHRASE_FILE ?? "";
const token = process.env.BACKUP_AGENT_TOKEN ?? "";
const keyPath = process.env.BACKUP_SIGNING_KEY_PATH ?? "";
const keyPublicMetadata = process.env.BACKUP_SIGNING_KEY_METADATA ?? "";
const port = Number(process.env.BACKUP_AGENT_PORT ?? 3200);
const artifactPattern = /^[A-Za-z0-9_.-]+\.enc$/;

await mkdir(root, { recursive: true, mode: 0o700 });

function json(response: import("node:http").ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

async function readBody(request: import("node:http").IncomingMessage) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1024 * 1024) throw new Error("Payload too large");
  }
  return body ? (JSON.parse(body) as Record<string, unknown>) : {};
}

async function checksum(path: string) {
  const hash = createHash("sha256");
  const data = await readFile(path);
  hash.update(data);
  return hash.digest("hex");
}

const gcmMagic = Buffer.from("S8JGCM1\n");

async function encryptFile(data: Buffer) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync((await readFile(passphraseFile, "utf8")).trim(), salt, 32);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([gcmMagic, salt, iv, cipher.getAuthTag(), ciphertext]);
}

async function decryptFile(path: string) {
  const data = await readFile(path);
  if (data.subarray(0, gcmMagic.length).equals(gcmMagic)) {
    const salt = data.subarray(8, 24);
    const iv = data.subarray(24, 36);
    const tag = data.subarray(36, 52);
    const ciphertext = data.subarray(52);
    const key = scryptSync((await readFile(passphraseFile, "utf8")).trim(), salt, 32);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }
  throw new Error("Unsupported or unauthenticated backup format");
}

let backupRunning = false;

async function assertCapacity() {
  const fs = await statfs(root);
  const freeBytes = Number(fs.bavail) * Number(fs.bsize);
  const minimum = Number(process.env.BACKUP_MIN_FREE_BYTES ?? 1024 * 1024 * 1024);
  if (freeBytes < minimum) throw new Error("Insufficient backup storage capacity");
}

async function manualBackup() {
  if (backupRunning) throw new Error("Another backup is already running");
  await assertCapacity();
  backupRunning = true;
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const dir = join(root, `backup-${id}`);
  const archive = join(root, `backup-${id}.tar.gz`);
  const artifact = join(root, `backup-${id}.enc`);
  try {
    await exec("sh", ["scripts/backup.sh", "--project", project, "--output", dir]);
    await exec("tar", ["-czf", archive, "-C", root, `backup-${id}`]);
    if (!passphraseFile) throw new Error("Backup encryption is not configured");
    await writeFile(artifact, await encryptFile(await readFile(archive)), { mode: 0o600 });
    const info = await stat(artifact);
    const hash = await checksum(artifact);
    let offsiteReplicationFailed = false;
    if (process.env.BACKUP_OFFSITE_DIR) {
      try {
        await copyFile(artifact, join(process.env.BACKUP_OFFSITE_DIR, `backup-${id}.enc`));
      } catch {
        offsiteReplicationFailed = true;
      }
    }
    return {
      artifactName: `backup-${id}.enc`,
      checksumSha256: hash,
      sizeBytes: info.size,
      offsiteReplicationFailed,
    };
  } finally {
    backupRunning = false;
    await rm(dir, { recursive: true, force: true });
    await rm(archive, { force: true });
  }
}

async function verifyArtifact(name: string) {
  if (!artifactPattern.test(name)) throw new Error("Invalid artifact name");
  const artifact = join(root, name);
  const temp = await mkdtemp(join(tmpdir(), "s8fr011-verify-"));
  try {
    const archive = join(temp, "backup.tar.gz");
    await writeFile(archive, await decryptFile(artifact), { mode: 0o600 });
    await exec("tar", ["-xzf", archive, "-C", temp]);
    const tempItems = await (await import("node:fs/promises")).readdir(temp);
    const dir = tempItems.find((item) => item.startsWith("backup-") && !item.endsWith(".tar.gz"));
    if (!dir) throw new Error("Backup payload missing");
    await exec("sh", ["scripts/verify-backup.sh", "--input", join(temp, dir)]);
    return { verified: true, checksumSha256: await checksum(artifact) };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function restoreDrill(name: string) {
  if (!artifactPattern.test(name)) throw new Error("Invalid artifact name");
  const temp = await mkdtemp(join(tmpdir(), "s8fr011-drill-"));
  try {
    const archive = join(temp, "backup.tar.gz");
    await writeFile(archive, await decryptFile(join(root, name)), { mode: 0o600 });
    await exec("tar", ["-xzf", archive, "-C", temp]);
    const items = await (await import("node:fs/promises")).readdir(temp);
    const dir = items.find((item) => item.startsWith("backup-") && !item.endsWith(".tar.gz"));
    if (!dir) throw new Error("Backup payload missing");
    const input = join(temp, dir);
    await exec("sh", ["scripts/verify-backup.sh", "--input", input]);
    await exec("sh", [
      "scripts/restore.sh",
      "--project",
      drillProject,
      "--input",
      input,
      "--confirm-disposable",
      drillProject,
    ]);
    return { restored: true, project: drillProject };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function signingKeyBackup() {
  if (!passphraseFile || !keyPath) throw new Error("Signing-key backup is not configured");
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const dir = join(root, `signing-key-${id}`);
  await exec("sh", [
    "scripts/backup-signing-key.sh",
    "--input",
    keyPath,
    "--output",
    dir,
    "--passphrase-file",
    passphraseFile,
    ...(keyPublicMetadata ? ["--public-metadata", keyPublicMetadata] : []),
  ]);
  const artifact = join(root, `signing-key-${id}.enc`);
  await exec("tar", [
    "-czf",
    join(root, `signing-key-${id}.tar.gz`),
    "-C",
    root,
    `signing-key-${id}`,
  ]);
  await writeFile(
    artifact,
    await encryptFile(await readFile(join(root, `signing-key-${id}.tar.gz`))),
    { mode: 0o600 },
  );
  await rm(dir, { recursive: true, force: true });
  await rm(join(root, `signing-key-${id}.tar.gz`), { force: true });
  return {
    artifactName: `signing-key-${id}.enc`,
    checksumSha256: await checksum(artifact),
    sizeBytes: (await stat(artifact)).size,
  };
}

const server = createServer(async (request, response) => {
  try {
    if (request.headers.authorization !== `Bearer ${token}`)
      return json(response, 401, { error: "Unauthorized" });
    if (request.method === "POST" && request.url === "/v1/backups")
      return json(response, 200, await manualBackup());
    if (request.method === "POST" && request.url === "/v1/verify") {
      const body = await readBody(request);
      return json(response, 200, await verifyArtifact(String(body.artifactName ?? "")));
    }
    if (request.method === "POST" && request.url === "/v1/drills") {
      const body = await readBody(request);
      return json(response, 200, await restoreDrill(String(body.artifactName ?? "")));
    }
    if (request.method === "POST" && request.url === "/v1/signing-key")
      return json(response, 200, await signingKeyBackup());
    if (request.method === "POST" && request.url === "/v1/import") {
      const name = String(request.headers["x-backup-filename"] ?? "");
      if (!artifactPattern.test(name))
        return json(response, 400, { error: "Invalid backup filename" });
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of request) {
        total += (chunk as Buffer).length;
        if (total > 512 * 1024 * 1024) return json(response, 413, { error: "Backup too large" });
        chunks.push(chunk as Buffer);
      }
      const path = join(root, name);
      await writeFile(path, Buffer.concat(chunks), { mode: 0o600 });
      try {
        await verifyArtifact(name);
      } catch (error) {
        await rm(path, { force: true });
        throw error;
      }
      const info = await stat(path);
      return json(response, 200, {
        artifactName: name,
        checksumSha256: await checksum(path),
        sizeBytes: info.size,
      });
    }
    const match = request.url?.match(/^\/v1\/backups\/([A-Za-z0-9_.-]+)$/);
    if (request.method === "GET" && match) {
      const name = match[1]!;
      if (!artifactPattern.test(name)) return json(response, 400, { error: "Invalid artifact" });
      const path = join(root, name);
      const info = await stat(path);
      response.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Length": info.size,
        "Content-Disposition": `attachment; filename="${name}"`,
      });
      createReadStream(path).pipe(response);
      return;
    }
    if (request.method === "DELETE" && match) {
      const name = match[1]!;
      if (!artifactPattern.test(name)) return json(response, 400, { error: "Invalid artifact" });
      await rm(join(root, name), { force: true });
      return json(response, 200, { deleted: true });
    }
    return json(response, 404, { error: "Not found" });
  } catch (error) {
    return json(response, 500, {
      error: error instanceof Error ? error.message : "Backup operation failed",
    });
  }
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`backup-agent listening on ${port}\n`);
});
