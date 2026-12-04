import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { constants as fsConstants, createReadStream } from "node:fs";
import {
  access,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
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

import { extractAndVerifyBackupArchive, type ArchiveLimits } from "./backup-archive.js";
import {
  assertBackupProjectName,
  backupAgentPort,
  backupAgentPositiveInteger,
  backupArtifactPattern,
  isBackupAgentAuthorized,
} from "./backup-agent-core.js";
import { decryptGcm, encryptGcm } from "./backup-crypto.js";
import {
  OffsiteError,
  readOffsiteArtifact,
  replicateOffsiteArtifact,
  resolveOffsiteDestination,
  verifyOffsiteHealth,
  type OffsiteReplicationResult,
} from "./backup-offsite.js";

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
const minimumOffsiteFreeBytes = backupAgentPositiveInteger(
  process.env.BACKUP_OFFSITE_MIN_FREE_BYTES,
  minimumFreeBytes,
);
const requestTimeoutMs = backupAgentPositiveInteger(
  process.env.BACKUP_AGENT_REQUEST_TIMEOUT_MS,
  15 * 60 * 1000,
);
const archiveLimits: ArchiveLimits = {
  maxArchiveBytes: backupAgentPositiveInteger(
    process.env.BACKUP_MAX_ARCHIVE_BYTES,
    512 * 1024 * 1024,
  ),
  maxExtractedBytes: backupAgentPositiveInteger(
    process.env.BACKUP_MAX_EXTRACTED_BYTES,
    2 * 1024 * 1024 * 1024,
  ),
  maxMediaEntries: backupAgentPositiveInteger(process.env.BACKUP_MAX_MEDIA_ENTRIES, 100_000),
};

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

async function readPassphrase() {
  return (await readFile(passphraseFile, "utf8")).trim();
}

async function encryptFile(data: Buffer) {
  return encryptGcm(data, await readPassphrase());
}

async function decryptFile(path: string) {
  return decryptGcm(await readFile(path), await readPassphrase());
}

async function safeArtifactPath(name: string) {
  if (!backupArtifactPattern.test(name)) throw new Error("Invalid artifact name");
  const path = join(root, name);
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error("Invalid artifact name");
  return path;
}

let backupRunning = false;
const offsiteRunning = new Set<string>();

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
    let offsiteReplication:
      | OffsiteReplicationResult
      | { status: "not_configured" }
      | { status: "failed"; failureCode: string; failureReason: string } = {
      status: "not_configured",
    };
    if (offsiteDirectory) {
      try {
        const destination = await resolveOffsiteDestination(offsiteDirectory, root);
        if (!destination) throw new Error("Off-site destination is unavailable");
        offsiteReplication = await replicateOffsiteArtifact({
          sourcePath: artifact,
          artifactName: `backup-${id}.enc`,
          destination,
          minimumFreeBytes: minimumOffsiteFreeBytes,
        });
      } catch (error) {
        offsiteReplication = {
          status: "failed",
          failureCode: error instanceof OffsiteError ? error.code : "OFFSITE_REPLICATION_FAILED",
          failureReason:
            error instanceof OffsiteError
              ? error.publicMessage
              : "Off-site replication did not complete safely",
        };
      }
    }
    return {
      artifactName: `backup-${id}.enc`,
      checksumSha256: hash,
      sizeBytes: info.size,
      offsiteReplication,
      offsiteReplicationFailed: offsiteReplication.status === "failed",
    };
  } finally {
    backupRunning = false;
    await rm(dir, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(partial, { force: true });
  }
}

async function verifyArtifactPath(artifactPath: string) {
  const temp = await mkdtemp(join(tmpdir(), "s8fr011-verify-"));
  try {
    const archive = join(temp, "backup.tar.gz");
    await writeFile(archive, await decryptFile(artifactPath), { mode: 0o600 });
    const extracted = await extractAndVerifyBackupArchive({
      archivePath: archive,
      workspace: temp,
      verifyScript: "scripts/verify-backup.sh",
      limits: archiveLimits,
    });
    return {
      verified: true,
      checksumSha256: await checksum(artifactPath),
      payloadName: extracted.payloadName,
      mediaEntries: extracted.mediaEntries,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function verifyArtifact(name: string) {
  return verifyArtifactPath(await safeArtifactPath(name));
}

async function restoreDrillPath(artifactPath: string, source: "local" | "offsite") {
  const temp = await mkdtemp(join(tmpdir(), "s8fr011-drill-"));
  try {
    const archive = join(temp, "backup.tar.gz");
    await writeFile(archive, await decryptFile(artifactPath), { mode: 0o600 });
    const extracted = await extractAndVerifyBackupArchive({
      archivePath: archive,
      workspace: temp,
      verifyScript: "scripts/verify-backup.sh",
      limits: archiveLimits,
    });
    await exec(
      "sh",
      [
        "scripts/restore.sh",
        "--project",
        drillProject,
        "--input",
        extracted.payloadDir,
        "--confirm-disposable",
        drillProject,
      ],
      { timeout: requestTimeoutMs },
    );
    return {
      restored: true,
      project: drillProject,
      source,
      checksumSha256: await checksum(artifactPath),
      mediaEntries: extracted.mediaEntries,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function restoreDrill(name: string) {
  return restoreDrillPath(await safeArtifactPath(name), "local");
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
  await verifyOffsiteHealth({
    configured: offsiteDirectory,
    backupRoot: root,
    minimumFreeBytes: minimumOffsiteFreeBytes,
  });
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
  let offsiteFailureCode: string | null = null;
  try {
    if (!(await readPassphrase())) throw new Error("Missing passphrase");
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
  } catch (error) {
    checks.offsite = "failed";
    offsiteFailureCode =
      error instanceof OffsiteError ? error.code : "OFFSITE_DESTINATION_UNAVAILABLE";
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
      ...(offsiteFailureCode ? { offsiteFailureCode } : {}),
    },
  };
}

function safeOperationError(error: unknown): string {
  if (error instanceof OffsiteError) return error.publicMessage;
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "EEXIST") return "Backup artifact already exists";
  const message = error instanceof Error ? error.message : "";
  if (message.includes("Off-site replication is not configured")) {
    return "Off-site replication is not configured";
  }
  if (message.includes("Off-site replication is already running")) {
    return "Off-site replication is already running";
  }
  if (
    message.includes("Unsafe archive entry") ||
    message.includes("Unexpected archive entry") ||
    message.includes("Backup payload") ||
    message.includes("Media archive") ||
    message.includes("Backup archive")
  ) {
    return "Backup archive validation failed";
  }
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

async function replicateOffsite(name: string) {
  if (!offsiteDirectory) throw new Error("Off-site replication is not configured");
  if (!backupArtifactPattern.test(name)) throw new Error("Invalid artifact name");
  if (offsiteRunning.has(name)) throw new Error("Off-site replication is already running");
  offsiteRunning.add(name);
  try {
    const destination = await resolveOffsiteDestination(offsiteDirectory, root);
    if (!destination) throw new Error("Off-site replication is not configured");
    const sourcePath = await safeArtifactPath(name);
    return await replicateOffsiteArtifact({
      sourcePath,
      artifactName: name,
      destination,
      minimumFreeBytes: minimumOffsiteFreeBytes,
    });
  } finally {
    offsiteRunning.delete(name);
  }
}

async function restoreOffsiteDrill(name: string, expectedChecksumSha256?: string) {
  if (!offsiteDirectory) throw new Error("Off-site replication is not configured");
  if (!backupArtifactPattern.test(name)) throw new Error("Invalid artifact name");
  const destination = await resolveOffsiteDestination(offsiteDirectory, root);
  if (!destination) throw new Error("Off-site replication is not configured");
  const artifact = await readOffsiteArtifact({
    destination,
    artifactName: name,
    ...(expectedChecksumSha256 ? { expectedChecksumSha256 } : {}),
  });
  return restoreDrillPath(artifact.path, "offsite");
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
    if (request.method === "POST" && request.url === "/v1/offsite/replicate") {
      const body = await readBody(request);
      return json(response, 200, await replicateOffsite(String(body.artifactName ?? "")));
    }
    if (request.method === "POST" && request.url === "/v1/offsite/drills") {
      const body = await readBody(request);
      const expected = String(body.checksumSha256 ?? "").trim();
      return json(
        response,
        200,
        await restoreOffsiteDrill(String(body.artifactName ?? ""), expected || undefined),
      );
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
        if (total > archiveLimits.maxArchiveBytes) {
          return json(response, 413, { error: "Backup too large" });
        }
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
      const path = await safeArtifactPath(name);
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
      await rm(await safeArtifactPath(name), { force: true });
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
