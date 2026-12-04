import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
} from "node:crypto";
import { execFile } from "node:child_process";
import { constants as fsConstants, createReadStream } from "node:fs";
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  statfs,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import {
  assertBackupProjectName,
  backupAgentPort,
  backupAgentPositiveInteger,
  backupArtifactPattern,
  isBackupAgentAuthorized,
} from "./backup-agent-core.js";

const exec = promisify(execFile);
const root = resolve(process.env.BACKUP_ROOT ?? "/tmp/hau-soc-backups");
const project = process.env.BACKUP_PROJECT ?? "hau-soc-badging";
const drillProject = process.env.BACKUP_DRILL_PROJECT ?? "hau-soc-badging-drill";
const passphraseFile = process.env.BACKUP_PASSPHRASE_FILE ?? "";
const keyPath = process.env.BACKUP_SIGNING_KEY_PATH ?? "";
const keyPublicMetadata = process.env.BACKUP_SIGNING_KEY_METADATA ?? "";
const offsiteDirectory = process.env.BACKUP_OFFSITE_DIR ?? "";
const port = backupAgentPort(process.env.BACKUP_AGENT_PORT);
const host = process.env.BACKUP_AGENT_HOST ?? "127.0.0.1";
const minimumFreeBytes = backupAgentPositiveInteger(
  process.env.BACKUP_MIN_FREE_BYTES,
  1024 * 1024 * 1024,
);
const requestTimeoutMs = backupAgentPositiveInteger(
  process.env.BACKUP_AGENT_REQUEST_TIMEOUT_MS,
  15 * 60 * 1000,
);

function configurationError(message: string): never {
  throw new Error(`Backup agent configuration error: ${message}`);
}

async function readToken(): Promise<string> {
  const tokenFile = process.env.BACKUP_AGENT_TOKEN_FILE;
  if (tokenFile) {
    try {
      return (await readFile(tokenFile, "utf8")).trim();
    } catch {
      configurationError("the authentication credential is unavailable");
    }
  }
  return (process.env.BACKUP_AGENT_TOKEN ?? "").trim();
}

const token = await readToken();
if (token.length < 32 || token.startsWith("replace-with-")) {
  configurationError("a unique authentication token of at least 32 characters is required");
}
if (!isIP(host)) configurationError("BACKUP_AGENT_HOST must be a literal IPv4 or IPv6 address");
assertBackupProjectName(project, "BACKUP_PROJECT");
assertBackupProjectName(drillProject, "BACKUP_DRILL_PROJECT");
if (!passphraseFile) configurationError("BACKUP_PASSPHRASE_FILE is required");
if (offsiteDirectory && !offsiteDirectory.startsWith("/")) {
  configurationError("BACKUP_OFFSITE_DIR must be an absolute path when configured");
}
try {
  if (!(await readFile(passphraseFile, "utf8")).trim()) {
    configurationError("the backup encryption passphrase is empty");
  }
} catch {
  configurationError("the backup encryption passphrase is unavailable");
}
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
  if (freeBytes < minimumFreeBytes) throw new Error("Insufficient backup storage capacity");
}

async function writeEncryptedArtifact(artifact: string, archive: string) {
  const partial = `${artifact}.partial`;
  await writeFile(partial, await encryptFile(await readFile(archive)), {
    mode: 0o600,
    flag: "wx",
  });
  await rename(partial, artifact);
}

async function manualBackup() {
  if (backupRunning) throw new Error("Another backup is already running");
  backupRunning = true;
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const dir = join(root, `backup-${id}`);
  const archive = join(root, `backup-${id}.tar.gz`);
  const artifact = join(root, `backup-${id}.enc`);
  const partial = `${artifact}.partial`;
  try {
    await assertCapacity();
    await exec("sh", ["scripts/backup.sh", "--project", project, "--output", dir], {
      timeout: requestTimeoutMs,
    });
    await exec("tar", ["-czf", archive, "-C", root, `backup-${id}`], {
      timeout: requestTimeoutMs,
    });
    await writeEncryptedArtifact(artifact, archive);
    const info = await stat(artifact);
    const hash = await checksum(artifact);
    let offsiteReplicationFailed = false;
    if (offsiteDirectory) {
      try {
        await copyFile(artifact, join(offsiteDirectory, `backup-${id}.enc`));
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
    await rm(partial, { force: true });
  }
}

async function verifyArtifact(name: string) {
  if (!backupArtifactPattern.test(name)) throw new Error("Invalid artifact name");
  const artifact = join(root, name);
  const temp = await mkdtemp(join(tmpdir(), "s8fr011-verify-"));
  try {
    const archive = join(temp, "backup.tar.gz");
    await writeFile(archive, await decryptFile(artifact), { mode: 0o600 });
    await exec("tar", ["-xzf", archive, "-C", temp], { timeout: requestTimeoutMs });
    const tempItems = await readdir(temp);
    const dir = tempItems.find((item) => item.startsWith("backup-") && !item.endsWith(".tar.gz"));
    if (!dir) throw new Error("Backup payload missing");
    await exec("sh", ["scripts/verify-backup.sh", "--input", join(temp, dir)], {
      timeout: requestTimeoutMs,
    });
    return { verified: true, checksumSha256: await checksum(artifact) };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function restoreDrill(name: string) {
  if (!backupArtifactPattern.test(name)) throw new Error("Invalid artifact name");
  const temp = await mkdtemp(join(tmpdir(), "s8fr011-drill-"));
  try {
    const archive = join(temp, "backup.tar.gz");
    await writeFile(archive, await decryptFile(join(root, name)), { mode: 0o600 });
    await exec("tar", ["-xzf", archive, "-C", temp], { timeout: requestTimeoutMs });
    const items = await readdir(temp);
    const dir = items.find((item) => item.startsWith("backup-") && !item.endsWith(".tar.gz"));
    if (!dir) throw new Error("Backup payload missing");
    const input = join(temp, dir);
    await exec("sh", ["scripts/verify-backup.sh", "--input", input], {
      timeout: requestTimeoutMs,
    });
    await exec(
      "sh",
      [
        "scripts/restore.sh",
        "--project",
        drillProject,
        "--input",
        input,
        "--confirm-disposable",
        drillProject,
      ],
      { timeout: requestTimeoutMs },
    );
    return { restored: true, project: drillProject };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function signingKeyBackup() {
  if (!keyPath) throw new Error("Signing-key backup is not configured");
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const dir = join(root, `signing-key-${id}`);
  const archive = join(root, `signing-key-${id}.tar.gz`);
  const artifact = join(root, `signing-key-${id}.enc`);
  const partial = `${artifact}.partial`;
  try {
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
    await exec("tar", ["-czf", archive, "-C", root, `signing-key-${id}`]);
    await writeEncryptedArtifact(artifact, archive);
    return {
      artifactName: `signing-key-${id}.enc`,
      checksumSha256: await checksum(artifact),
      sizeBytes: (await stat(artifact)).size,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(partial, { force: true });
  }
}

async function checkDependencies() {
  await exec("sh", ["-c", "command -v tar >/dev/null && command -v docker >/dev/null"], {
    timeout: 5000,
  });
  await exec("sh", ["-c", "command -v sha256sum >/dev/null || command -v shasum >/dev/null"], {
    timeout: 5000,
  });
  await exec("tar", ["--version"], { timeout: 5000 });
  await exec("docker", ["info", "--format", "{{.ServerVersion}}"], { timeout: 5000 });
  await exec("docker", ["compose", "version"], { timeout: 5000 });
}

async function checkStorage() {
  const info = await stat(root);
  if (!info.isDirectory()) throw new Error("Backup root is not a directory");
  await access(root, fsConstants.R_OK | fsConstants.W_OK);
  await assertCapacity();
}

async function checkOffsite() {
  if (!offsiteDirectory) return "not_configured" as const;
  const info = await stat(offsiteDirectory);
  if (!info.isDirectory()) throw new Error("Off-site destination is not a directory");
  await access(offsiteDirectory, fsConstants.R_OK | fsConstants.W_OK);
  return "ready" as const;
}

async function readiness() {
  const checks = {
    configuration: "ready" as "ready" | "failed",
    dependencies: "ready" as "ready" | "failed",
    storage: "ready" as "ready" | "failed",
    offsite: "ready" as "ready" | "failed" | "not_configured",
  };
  const failures: string[] = [];
  try {
    if (!(await readFile(passphraseFile, "utf8")).trim()) throw new Error("Missing passphrase");
  } catch {
    checks.configuration = "failed";
    failures.push("CONFIGURATION_UNAVAILABLE");
  }
  try {
    await checkDependencies();
  } catch {
    checks.dependencies = "failed";
    failures.push("RUNTIME_DEPENDENCIES_UNAVAILABLE");
  }
  try {
    await checkStorage();
  } catch (error) {
    checks.storage = "failed";
    failures.push(
      error instanceof Error && error.message.includes("Insufficient backup storage")
        ? "INSUFFICIENT_STORAGE"
        : "STORAGE_UNAVAILABLE",
    );
  }
  try {
    checks.offsite = await checkOffsite();
  } catch {
    checks.offsite = "failed";
    failures.push("OFFSITE_DESTINATION_UNAVAILABLE");
  }
  const ready = failures.length === 0;
  return {
    httpStatus: ready ? 200 : 503,
    body: {
      status: ready ? "ready" : "not_ready",
      readiness: ready ? "ready" : "not_ready",
      checks,
      failures,
    },
  };
}

function safeOperationError(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "EEXIST") return "Backup artifact already exists";
  const message = error instanceof Error ? error.message : "";
  if (message.includes("Another backup is already running")) {
    return "Another backup is already running";
  }
  if (message.includes("Insufficient backup storage")) {
    return "Insufficient backup storage capacity";
  }
  if (message.includes("Invalid artifact name")) return "Invalid artifact name";
  if (message.includes("Unsupported or unauthenticated backup format")) {
    return "Unsupported or unauthenticated backup format";
  }
  if (message.includes("Backup payload missing")) return "Backup payload missing";
  if (message.includes("Signing-key backup is not configured")) {
    return "Signing-key backup is not configured";
  }
  return "Backup agent operation failed";
}

const server = createServer(async (request, response) => {
  try {
    if (!isBackupAgentAuthorized(request.headers.authorization, token)) {
      return json(response, 401, { error: "Unauthorized" });
    }
    if (request.method === "GET" && request.url === "/v1/health") {
      const health = await readiness();
      return json(response, health.httpStatus, health.body);
    }
    if (request.method === "POST" && request.url === "/v1/backups") {
      return json(response, 200, await manualBackup());
    }
    if (request.method === "POST" && request.url === "/v1/verify") {
      const body = await readBody(request);
      return json(response, 200, await verifyArtifact(String(body.artifactName ?? "")));
    }
    if (request.method === "POST" && request.url === "/v1/drills") {
      const body = await readBody(request);
      return json(response, 200, await restoreDrill(String(body.artifactName ?? "")));
    }
    if (request.method === "POST" && request.url === "/v1/signing-key") {
      return json(response, 200, await signingKeyBackup());
    }
    if (request.method === "POST" && request.url === "/v1/import") {
      const name = String(request.headers["x-backup-filename"] ?? "");
      if (!backupArtifactPattern.test(name)) {
        return json(response, 400, { error: "Invalid backup filename" });
      }
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of request) {
        total += (chunk as Buffer).length;
        if (total > 512 * 1024 * 1024) return json(response, 413, { error: "Backup too large" });
        chunks.push(chunk as Buffer);
      }
      const path = join(root, name);
      await writeFile(path, Buffer.concat(chunks), { mode: 0o600, flag: "wx" });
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
      if (!backupArtifactPattern.test(name)) {
        return json(response, 400, { error: "Invalid artifact" });
      }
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
      if (!backupArtifactPattern.test(name)) {
        return json(response, 400, { error: "Invalid artifact" });
      }
      await rm(join(root, name), { force: true });
      return json(response, 200, { deleted: true });
    }
    return json(response, 404, { error: "Not found" });
  } catch (error) {
    if (response.headersSent) {
      response.destroy();
      return;
    }
    return json(response, 500, { error: safeOperationError(error) });
  }
});

server.requestTimeout = requestTimeoutMs;
server.headersTimeout = 15_000;
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 25_000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);

server.listen(port, host, () => {
  process.stdout.write(`backup-agent listening on ${host}:${port}\n`);
});
