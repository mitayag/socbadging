import { execFile } from "node:child_process";
import { lstat, stat } from "node:fs/promises";
import { join, posix } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type ArchiveLimits = {
  maxArchiveBytes: number;
  maxExtractedBytes: number;
  maxMediaEntries: number;
};

export type ExtractedBackup = {
  payloadDir: string;
  payloadName: string;
  extractedBytes: number;
  mediaEntries: number;
};

const payloadPrefixPattern = /^backup-[A-Za-z0-9_.-]+$/;
const requiredFiles = ["backup.properties", "database.sql", "media.tar.gz", "SHA256SUMS"];

function safeArchiveEntry(value: string): string {
  const raw = value.startsWith("./") ? value.slice(2) : value;
  const normalized = raw.replace(/\/+$/, "");
  if (!normalized) {
    if (raw === "" && value.endsWith("/")) return ".";
    throw new Error("Unsafe archive entry");
  }
  if (normalized.startsWith("/") || normalized.includes("\\")) {
    throw new Error("Unsafe archive entry");
  }
  const clean = posix.normalize(normalized);
  if (clean === ".") return clean;
  if (clean === ".." || clean.startsWith("../") || clean.startsWith("/")) {
    throw new Error("Unsafe archive entry");
  }
  return clean;
}

async function listArchive(path: string, maxBuffer: number): Promise<string[]> {
  const { stdout } = await exec("tar", ["-tzf", path], { maxBuffer });
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

async function listArchiveTypes(path: string, maxBuffer: number): Promise<string[]> {
  const { stdout } = await exec("tar", ["-tvzf", path], { maxBuffer });
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

async function validateOuterArchive(archivePath: string, limits: ArchiveLimits) {
  const archiveInfo = await lstat(archivePath);
  if (!archiveInfo.isFile() || archiveInfo.isSymbolicLink()) {
    throw new Error("Backup archive is not a regular file");
  }
  if (archiveInfo.size > limits.maxArchiveBytes) {
    throw new Error("Backup archive exceeds the configured size limit");
  }

  const entries = (await listArchive(archivePath, 4 * 1024 * 1024)).map(safeArchiveEntry);
  const types = await listArchiveTypes(archivePath, 4 * 1024 * 1024);
  if (entries.length !== types.length) throw new Error("Backup archive listing is inconsistent");
  for (const line of types) {
    const type = line[0];
    if (type !== "-" && type !== "d") throw new Error("Unsafe archive entry type");
  }

  const prefixes = new Set(entries.map((entry) => entry.split("/")[0] ?? ""));
  if (prefixes.size !== 1) throw new Error("Backup archive must contain one payload directory");
  const payloadName = [...prefixes][0]!;
  if (!payloadPrefixPattern.test(payloadName)) throw new Error("Invalid backup payload directory");

  const allowed = new Set([payloadName, ...requiredFiles.map((file) => `${payloadName}/${file}`)]);
  const unique = new Set(entries);
  if (unique.size !== entries.length) throw new Error("Backup archive contains duplicate entries");
  for (const entry of entries) {
    if (!allowed.has(entry)) throw new Error("Unexpected archive entry");
  }
  for (const file of requiredFiles) {
    if (!unique.has(`${payloadName}/${file}`)) throw new Error("Backup payload is incomplete");
  }
  return payloadName;
}

function tarEntrySize(line: string): number {
  const tokens = line.split(/\s+/);
  for (let index = 2; index < tokens.length - 1; index += 1) {
    const token = tokens[index];
    const next = tokens[index + 1];
    if (!token || !/^\d+$/.test(token) || !next) continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(next) || /^[A-Z][a-z]{2}$/.test(next)) {
      return Number(token);
    }
  }
  throw new Error("Media archive metadata is invalid");
}

async function validateMediaArchive(
  mediaPath: string,
  limits: ArchiveLimits,
): Promise<{ entries: number; bytes: number }> {
  const entries = (await listArchive(mediaPath, 16 * 1024 * 1024)).map(safeArchiveEntry);
  if (entries.length > limits.maxMediaEntries)
    throw new Error("Media archive entry limit exceeded");
  const types = await listArchiveTypes(mediaPath, 16 * 1024 * 1024);
  if (types.length !== entries.length) throw new Error("Media archive listing is inconsistent");

  let bytes = 0;
  for (const line of types) {
    const type = line[0];
    if (type !== "-" && type !== "d") throw new Error("Unsafe media archive entry type");
    bytes += tarEntrySize(line);
    if (!Number.isSafeInteger(bytes) || bytes > limits.maxExtractedBytes) {
      throw new Error("Media archive exceeds the configured extraction limit");
    }
  }
  return { entries: entries.length, bytes };
}

export async function extractAndVerifyBackupArchive(input: {
  archivePath: string;
  workspace: string;
  verifyScript: string;
  limits: ArchiveLimits;
}): Promise<ExtractedBackup> {
  const payloadName = await validateOuterArchive(input.archivePath, input.limits);
  await exec("tar", ["-xzf", input.archivePath, "-C", input.workspace], {
    timeout: 10 * 60 * 1000,
  });
  const payloadDir = join(input.workspace, payloadName);
  const payloadInfo = await lstat(payloadDir);
  if (!payloadInfo.isDirectory() || payloadInfo.isSymbolicLink()) {
    throw new Error("Backup payload directory is unsafe");
  }

  let extractedBytes = 0;
  for (const file of requiredFiles) {
    const info = await lstat(join(payloadDir, file));
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Backup payload is unsafe");
    extractedBytes += info.size;
    if (extractedBytes > input.limits.maxExtractedBytes) {
      throw new Error("Backup payload exceeds the configured extraction limit");
    }
  }
  const media = await validateMediaArchive(join(payloadDir, "media.tar.gz"), input.limits);
  await exec("sh", [input.verifyScript, "--input", payloadDir], {
    timeout: 10 * 60 * 1000,
  });
  return {
    payloadDir,
    payloadName,
    extractedBytes: extractedBytes + media.bytes,
    mediaEntries: media.entries,
  };
}

export async function inspectBackupArchive(
  archivePath: string,
  limits: ArchiveLimits,
): Promise<{ payloadName: string; archiveBytes: number }> {
  const payloadName = await validateOuterArchive(archivePath, limits);
  return { payloadName, archiveBytes: (await stat(archivePath)).size };
}
