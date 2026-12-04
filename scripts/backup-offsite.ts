import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants, createReadStream } from "node:fs";
import {
  access,
  chmod,
  copyFile,
  link,
  lstat,
  open,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  statfs,
  unlink,
  writeFile,
} from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";

export type OffsiteFailureCode =
  | "OFFSITE_NOT_ABSOLUTE"
  | "OFFSITE_PATH_TRAVERSAL"
  | "OFFSITE_SYMLINK"
  | "OFFSITE_NOT_DIRECTORY"
  | "OFFSITE_PERMISSIONS"
  | "OFFSITE_OWNERSHIP"
  | "OFFSITE_OVERLAPS_BACKUP_ROOT"
  | "OFFSITE_UNAVAILABLE"
  | "OFFSITE_INSUFFICIENT_STORAGE"
  | "OFFSITE_RECOVERY_POINT_EXISTS"
  | "OFFSITE_INTEGRITY_FAILED"
  | "OFFSITE_UNSAFE_ENTRY"
  | "OFFSITE_NOT_FOUND"
  | "OFFSITE_RECOVERY_POINT_UNVERIFIED";

export class OffsiteError extends Error {
  constructor(
    readonly code: OffsiteFailureCode,
    readonly publicMessage: string,
  ) {
    super(publicMessage);
    this.name = "OffsiteError";
  }
}

export type OffsiteDestination = {
  path: string;
  device: string;
  inode: string;
  mode: number;
};

export type OffsiteReplicationResult = {
  status: "replicated" | "already_replicated";
  artifactName: string;
  checksumSha256: string;
  sizeBytes: number;
  replicatedAt: string;
};

function publicError(code: OffsiteFailureCode, publicMessage: string): OffsiteError {
  return new OffsiteError(code, publicMessage);
}

async function checksumFile(path: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", rejectPromise);
    stream.on("end", resolvePromise);
  });
  return hash.digest("hex");
}

function isMissing(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "ENOENT";
}

function isExists(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "EEXIST";
}

export async function resolveOffsiteDestination(
  configured: string,
  backupRoot: string,
): Promise<OffsiteDestination | null> {
  if (!configured.trim()) return null;
  if (!isAbsolute(configured)) {
    throw publicError("OFFSITE_NOT_ABSOLUTE", "Off-site destination must be an absolute path");
  }
  const normalized = configured.replace(/\/+$/, "") || "/";
  if (normalized === "/") {
    throw publicError("OFFSITE_PATH_TRAVERSAL", "Off-site destination is too broad");
  }
  if (normalized !== resolve(normalized)) {
    throw publicError(
      "OFFSITE_PATH_TRAVERSAL",
      "Off-site destination must not contain traversal segments",
    );
  }

  let configuredInfo;
  try {
    configuredInfo = await lstat(normalized);
  } catch {
    throw publicError("OFFSITE_UNAVAILABLE", "Off-site destination is unavailable");
  }
  if (configuredInfo.isSymbolicLink()) {
    throw publicError("OFFSITE_SYMLINK", "Off-site destination must not be a symbolic link");
  }

  let canonical: string;
  try {
    canonical = await realpath(normalized);
  } catch {
    throw publicError("OFFSITE_UNAVAILABLE", "Off-site destination is unavailable");
  }

  let info;
  try {
    info = await lstat(canonical);
  } catch {
    throw publicError("OFFSITE_UNAVAILABLE", "Off-site destination is unavailable");
  }
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw publicError("OFFSITE_NOT_DIRECTORY", "Off-site destination must be a directory");
  }
  if ((info.mode & 0o077) !== 0) {
    throw publicError(
      "OFFSITE_PERMISSIONS",
      "Off-site destination permissions must be restricted to its owner",
    );
  }
  const uid = process.getuid?.();
  if (uid !== undefined && info.uid !== uid) {
    throw publicError("OFFSITE_OWNERSHIP", "Off-site destination must be owned by the agent user");
  }

  let rootReal: string;
  try {
    rootReal = await realpath(resolve(backupRoot));
  } catch {
    throw publicError("OFFSITE_UNAVAILABLE", "Backup storage is unavailable");
  }
  if (
    canonical === rootReal ||
    canonical.startsWith(`${rootReal}${sep}`) ||
    rootReal.startsWith(`${canonical}${sep}`)
  ) {
    throw publicError(
      "OFFSITE_OVERLAPS_BACKUP_ROOT",
      "Off-site destination must be separate from the primary backup root",
    );
  }

  return {
    path: canonical,
    device: String(info.dev),
    inode: String(info.ino),
    mode: info.mode & 0o777,
  };
}

export async function assertOffsiteUnchanged(destination: OffsiteDestination): Promise<void> {
  let canonical: string;
  try {
    canonical = await realpath(destination.path);
  } catch {
    throw publicError("OFFSITE_UNAVAILABLE", "Off-site destination is unavailable");
  }
  if (canonical !== destination.path) {
    throw publicError("OFFSITE_SYMLINK", "Off-site destination changed unexpectedly");
  }
  let info;
  try {
    info = await lstat(destination.path);
  } catch {
    throw publicError("OFFSITE_UNAVAILABLE", "Off-site destination is unavailable");
  }
  if (
    info.isSymbolicLink() ||
    !info.isDirectory() ||
    String(info.dev) !== destination.device ||
    String(info.ino) !== destination.inode ||
    (info.mode & 0o777) !== destination.mode
  ) {
    throw publicError("OFFSITE_SYMLINK", "Off-site destination changed unexpectedly");
  }
}

export async function assertOffsiteCapacity(
  destination: OffsiteDestination,
  incomingBytes: number,
  minimumFreeBytes: number,
): Promise<void> {
  const fs = await statfs(destination.path);
  const freeBytes = Number(fs.bavail) * Number(fs.bsize);
  const required = Math.max(minimumFreeBytes, incomingBytes);
  if (!Number.isSafeInteger(freeBytes) || freeBytes < required) {
    throw publicError("OFFSITE_INSUFFICIENT_STORAGE", "Insufficient off-site storage capacity");
  }
}

async function cleanupPartialFiles(destination: OffsiteDestination, artifactName: string) {
  const entries = await readdir(destination.path);
  const prefix = `.${artifactName}.`;
  for (const entry of entries) {
    if (!entry.startsWith(prefix) || !entry.endsWith(".partial")) continue;
    await rm(join(destination.path, entry), { force: true });
  }
}

async function syncFile(path: string) {
  const handle = await open(path, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function writeMetadata(
  destination: OffsiteDestination,
  result: OffsiteReplicationResult,
): Promise<void> {
  const metadataPath = join(destination.path, `${result.artifactName}.metadata.json`);
  const metadata = {
    format: "hau-soc-offsite-v1",
    artifactName: result.artifactName,
    checksumSha256: result.checksumSha256,
    sizeBytes: result.sizeBytes,
    replicatedAt: result.replicatedAt,
    verification: "sha256-match",
  };
  try {
    await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`, {
      mode: 0o600,
      flag: "wx",
    });
  } catch (error) {
    if (!isExists(error)) throw error;
  }
}

export async function verifyOffsiteHealth(input: {
  configured: string;
  backupRoot: string;
  minimumFreeBytes: number;
}): Promise<{ status: "not_configured" | "ready"; destination: OffsiteDestination | null }> {
  const destination = await resolveOffsiteDestination(input.configured, input.backupRoot);
  if (!destination) return { status: "not_configured", destination: null };
  await assertOffsiteUnchanged(destination);
  await access(destination.path, fsConstants.R_OK | fsConstants.W_OK);
  await assertOffsiteCapacity(destination, 0, input.minimumFreeBytes);
  const probe = join(destination.path, `.hau-offsite-health-${randomUUID()}.probe`);
  try {
    await writeFile(probe, "ready\n", { mode: 0o600, flag: "wx" });
    await syncFile(probe);
  } finally {
    await rm(probe, { force: true });
  }
  await assertOffsiteUnchanged(destination);
  return { status: "ready", destination };
}

export async function replicateOffsiteArtifact(input: {
  sourcePath: string;
  artifactName: string;
  destination: OffsiteDestination;
  minimumFreeBytes: number;
}): Promise<OffsiteReplicationResult> {
  await assertOffsiteUnchanged(input.destination);
  const sourceInfo = await lstat(input.sourcePath);
  if (!sourceInfo.isFile() || sourceInfo.isSymbolicLink()) {
    throw publicError("OFFSITE_UNSAFE_ENTRY", "Backup artifact is not a regular file");
  }
  const sourceChecksum = await checksumFile(input.sourcePath);
  const destinationPath = join(input.destination.path, input.artifactName);

  let existing;
  try {
    existing = await lstat(destinationPath);
  } catch (error) {
    if (!isMissing(error)) {
      throw publicError("OFFSITE_UNAVAILABLE", "Off-site destination is unavailable");
    }
  }
  if (existing) {
    if (existing.isSymbolicLink() || !existing.isFile()) {
      throw publicError("OFFSITE_UNSAFE_ENTRY", "Off-site recovery point is not a regular file");
    }
    const existingChecksum = await checksumFile(destinationPath);
    if (existingChecksum !== sourceChecksum) {
      throw publicError(
        "OFFSITE_RECOVERY_POINT_EXISTS",
        "Off-site recovery point already exists and does not match the source artifact",
      );
    }
    return {
      status: "already_replicated",
      artifactName: input.artifactName,
      checksumSha256: existingChecksum,
      sizeBytes: existing.size,
      replicatedAt: existing.mtime.toISOString(),
    };
  }

  await assertOffsiteCapacity(input.destination, sourceInfo.size, input.minimumFreeBytes);
  await cleanupPartialFiles(input.destination, input.artifactName);
  const partial = join(input.destination.path, `.${input.artifactName}.${randomUUID()}.partial`);
  try {
    await copyFile(input.sourcePath, partial, fsConstants.COPYFILE_EXCL);
    await chmod(partial, 0o600);
    await syncFile(partial);
    const partialChecksum = await checksumFile(partial);
    if (partialChecksum !== sourceChecksum) {
      throw publicError("OFFSITE_INTEGRITY_FAILED", "Off-site copy failed integrity verification");
    }

    try {
      await link(partial, destinationPath);
    } catch (error) {
      if (!isExists(error)) throw error;
      const raced = await lstat(destinationPath);
      if (raced.isSymbolicLink() || !raced.isFile()) {
        throw publicError("OFFSITE_UNSAFE_ENTRY", "Off-site recovery point is not a regular file");
      }
      const racedChecksum = await checksumFile(destinationPath);
      if (racedChecksum !== sourceChecksum) {
        throw publicError(
          "OFFSITE_RECOVERY_POINT_EXISTS",
          "Off-site recovery point already exists and does not match the source artifact",
        );
      }
      return {
        status: "already_replicated",
        artifactName: input.artifactName,
        checksumSha256: racedChecksum,
        sizeBytes: raced.size,
        replicatedAt: raced.mtime.toISOString(),
      };
    }
    await unlink(partial);

    const finalChecksum = await checksumFile(destinationPath);
    if (finalChecksum !== sourceChecksum) {
      await rm(destinationPath, { force: true });
      throw publicError("OFFSITE_INTEGRITY_FAILED", "Off-site copy failed integrity verification");
    }
    await assertOffsiteUnchanged(input.destination);
    const finalInfo = await stat(destinationPath);
    const result: OffsiteReplicationResult = {
      status: "replicated",
      artifactName: input.artifactName,
      checksumSha256: finalChecksum,
      sizeBytes: finalInfo.size,
      replicatedAt: new Date().toISOString(),
    };
    await writeMetadata(input.destination, result);
    return result;
  } catch (error) {
    await rm(partial, { force: true });
    if (error instanceof OffsiteError) throw error;
    throw publicError("OFFSITE_INTEGRITY_FAILED", "Off-site copy did not complete safely");
  } finally {
    await rm(partial, { force: true });
  }
}

export async function readOffsiteArtifact(input: {
  destination: OffsiteDestination;
  artifactName: string;
  expectedChecksumSha256?: string;
}): Promise<{ path: string; checksumSha256: string; sizeBytes: number }> {
  await assertOffsiteUnchanged(input.destination);
  const path = join(input.destination.path, input.artifactName);
  let info;
  try {
    info = await lstat(path);
  } catch {
    throw publicError("OFFSITE_NOT_FOUND", "Off-site recovery point is unavailable");
  }
  if (info.isSymbolicLink() || !info.isFile()) {
    throw publicError("OFFSITE_UNSAFE_ENTRY", "Off-site recovery point is not a regular file");
  }
  const checksum = await checksumFile(path);
  if (input.expectedChecksumSha256 && checksum !== input.expectedChecksumSha256) {
    throw publicError(
      "OFFSITE_INTEGRITY_FAILED",
      "Off-site recovery point failed integrity verification",
    );
  }
  return { path, checksumSha256: checksum, sizeBytes: info.size };
}

export async function readOffsiteMetadata(
  destination: OffsiteDestination,
  artifactName: string,
): Promise<Record<string, unknown> | null> {
  try {
    const data = await readFile(join(destination.path, `${artifactName}.metadata.json`), "utf8");
    return JSON.parse(data) as Record<string, unknown>;
  } catch {
    return null;
  }
}
