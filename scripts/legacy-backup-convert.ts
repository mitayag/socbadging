import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import {
  chmod,
  link,
  lstat,
  mkdtemp,
  open,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";

import { extractAndVerifyBackupArchive, type ArchiveLimits } from "./backup-archive.js";
import {
  decryptGcm,
  detectBackupFormat,
  encryptGcm,
  legacyCbcKdfIterations,
} from "./backup-crypto.js";

const exec = promisify(execFile);

type LegacyProvenance = {
  sourceArtifactName: string;
  sourceSha256: string;
  format: "legacy-openssl-aes-256-cbc-pbkdf2-600000";
  trusted: true;
  approvalReference: string;
  expectedDatabaseSqlSha256?: string;
  expectedMediaTarGzSha256?: string;
};

type Arguments = {
  input: string;
  output: string;
  legacyPassphraseFile: string;
  currentPassphraseFile: string;
  provenance: string;
  inspect: boolean;
};

const usage =
  "Usage: legacy-backup-convert --input ABSOLUTE_LEGACY.enc --output ABSOLUTE_NEW.enc " +
  "--legacy-passphrase-file ABSOLUTE_FILE --current-passphrase-file ABSOLUTE_FILE " +
  "--provenance ABSOLUTE_JSON [--inspect]";

function parseArguments(argv: string[]): Arguments {
  const values: Record<string, string> = {};
  let inspect = false;
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index]!;
    if (key === "--inspect") {
      inspect = true;
      continue;
    }
    const value = argv[index + 1];
    if (!value || !key.startsWith("--")) throw new Error(usage);
    values[key] = value;
    index += 1;
  }
  const input = values["--input"] ?? "";
  const output = values["--output"] ?? "";
  const legacyPassphraseFile = values["--legacy-passphrase-file"] ?? "";
  const currentPassphraseFile = values["--current-passphrase-file"] ?? "";
  const provenance = values["--provenance"] ?? "";
  if (!input || !output || !legacyPassphraseFile || !currentPassphraseFile || !provenance) {
    throw new Error(usage);
  }
  return {
    input,
    output,
    legacyPassphraseFile,
    currentPassphraseFile,
    provenance,
    inspect,
  };
}

function assertAbsolute(value: string, label: string): string {
  if (!isAbsolute(value)) throw new Error(`${label} must be an absolute path`);
  const normalized = value.replace(/\/+$/, "") || "/";
  if (normalized === "/" || normalized !== resolve(normalized)) {
    throw new Error(`${label} must not contain traversal segments`);
  }
  return normalized;
}

async function assertRegularFile(path: string, label: string) {
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new Error(`${label} must be a regular file`);
  }
  return info;
}

async function readProtectedValue(path: string, label: string): Promise<string> {
  await assertRegularFile(path, label);
  const value = (await readFile(path, "utf8")).trim();
  if (!value) throw new Error(`${label} is empty`);
  return value;
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  hash.update(await readFile(path));
  return hash.digest("hex");
}

async function payloadManifestSha256(payloadDir: string): Promise<string> {
  const hash = createHash("sha256");
  for (const file of ["SHA256SUMS", "backup.properties", "database.sql", "media.tar.gz"]) {
    hash.update(`${file}\0${await sha256File(join(payloadDir, file))}\n`);
  }
  return hash.digest("hex");
}

async function syncFile(path: string) {
  const handle = await open(path, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

function archiveLimits(): ArchiveLimits {
  return {
    maxArchiveBytes: Number(process.env.LEGACY_MAX_ARCHIVE_BYTES ?? 512 * 1024 * 1024),
    maxExtractedBytes: Number(process.env.LEGACY_MAX_EXTRACTED_BYTES ?? 2 * 1024 * 1024 * 1024),
    maxMediaEntries: Number(process.env.LEGACY_MAX_MEDIA_ENTRIES ?? 100_000),
  };
}

async function readProvenance(path: string, sourceName: string, sourceSha256: string) {
  await assertRegularFile(path, "Provenance file");
  const info = await stat(path);
  if (info.size > 1024 * 1024) throw new Error("Provenance file is too large");
  let parsed: Partial<LegacyProvenance>;
  try {
    parsed = JSON.parse(await readFile(path, "utf8")) as Partial<LegacyProvenance>;
  } catch {
    throw new Error("Provenance file is malformed");
  }
  if (parsed.trusted !== true) {
    throw new Error("UNTRUSTED_LEGACY_ARCHIVE: operator review is required");
  }
  if (parsed.format !== "legacy-openssl-aes-256-cbc-pbkdf2-600000") {
    throw new Error("Provenance does not identify the supported legacy format");
  }
  if (parsed.sourceArtifactName !== sourceName) {
    throw new Error("Provenance source artifact name does not match");
  }
  if (!/^[a-f0-9]{64}$/.test(parsed.sourceSha256 ?? "")) {
    throw new Error("Provenance source checksum is invalid");
  }
  if (parsed.sourceSha256 !== sourceSha256) {
    throw new Error("LEGACY_PROVENANCE_MISMATCH: source artifact checksum does not match");
  }
  if (!parsed.approvalReference?.trim()) {
    throw new Error("Provenance approval reference is required");
  }
  for (const value of [parsed.expectedDatabaseSqlSha256, parsed.expectedMediaTarGzSha256]) {
    if (value !== undefined && !/^[a-f0-9]{64}$/.test(value)) {
      throw new Error("Provenance payload checksum is invalid");
    }
  }
  return parsed as LegacyProvenance;
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const input = assertAbsolute(args.input, "Legacy input");
  const output = assertAbsolute(args.output, "Converted output");
  const legacyPassphraseFile = assertAbsolute(args.legacyPassphraseFile, "Legacy passphrase file");
  const currentPassphraseFile = assertAbsolute(
    args.currentPassphraseFile,
    "Current passphrase file",
  );
  const provenanceFile = assertAbsolute(args.provenance, "Provenance file");

  const inputInfo = await assertRegularFile(input, "Legacy input");
  const sourceSha256 = await sha256File(input);
  const header = (await readFile(input)).subarray(0, 8);
  const format = detectBackupFormat(header);
  if (format !== "legacy-openssl-aes-256-cbc-pbkdf2-600000") {
    throw new Error("Unsupported legacy archive format");
  }
  if (inputInfo.size > archiveLimits().maxArchiveBytes) {
    throw new Error("Legacy archive exceeds the configured size limit");
  }
  const provenance = await readProvenance(provenanceFile, basename(input), sourceSha256);

  if (args.inspect) {
    process.stdout.write(
      `${JSON.stringify({
        format,
        sourceArtifactName: basename(input),
        sourceSha256,
        sizeBytes: inputInfo.size,
        trusted: true,
        approvalReference: provenance.approvalReference,
        encryption: "unauthenticated-aes-256-cbc",
      })}\n`,
    );
    return;
  }

  if (await lstat(output).catch(() => null)) {
    throw new Error("Converted output must not already exist");
  }
  const outputParent = dirname(output);
  const parentInfo = await lstat(outputParent);
  if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) {
    throw new Error("Converted output parent is unsafe");
  }
  await realpath(outputParent);

  await readProtectedValue(legacyPassphraseFile, "Legacy passphrase file");
  const currentPassphrase = await readProtectedValue(
    currentPassphraseFile,
    "Current passphrase file",
  );

  const workspace = await mkdtemp(join(tmpdir(), "hau-legacy-convert-"));
  const partial = `${output}.${process.pid}.partial`;
  let outputCreated = false;
  let completed = false;
  try {
    const decryptedArchive = join(workspace, "legacy-payload.tar.gz");
    try {
      await exec(
        "openssl",
        [
          "enc",
          "-d",
          "-aes-256-cbc",
          "-salt",
          "-pbkdf2",
          "-iter",
          String(legacyCbcKdfIterations),
          "-in",
          input,
          "-out",
          decryptedArchive,
          "-pass",
          `file:${legacyPassphraseFile}`,
        ],
        { timeout: 10 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 },
      );
    } catch {
      throw new Error(
        "LEGACY_DECRYPTION_FAILED: legacy archive could not be decrypted with the supplied passphrase or is malformed",
      );
    }
    await chmod(decryptedArchive, 0o600);

    const legacyPayload = await extractAndVerifyBackupArchive({
      archivePath: decryptedArchive,
      workspace,
      verifyScript: resolve("scripts/verify-backup.sh"),
      limits: archiveLimits(),
    });
    const legacyManifest = await payloadManifestSha256(legacyPayload.payloadDir);
    if (
      provenance.expectedDatabaseSqlSha256 &&
      (await sha256File(join(legacyPayload.payloadDir, "database.sql"))) !==
        provenance.expectedDatabaseSqlSha256
    ) {
      throw new Error("LEGACY_PROVENANCE_MISMATCH: database checksum does not match");
    }
    if (
      provenance.expectedMediaTarGzSha256 &&
      (await sha256File(join(legacyPayload.payloadDir, "media.tar.gz"))) !==
        provenance.expectedMediaTarGzSha256
    ) {
      throw new Error("LEGACY_PROVENANCE_MISMATCH: media checksum does not match");
    }

    const encrypted = encryptGcm(await readFile(decryptedArchive), currentPassphrase);
    await writeFile(partial, encrypted, { mode: 0o600, flag: "wx" });
    await syncFile(partial);
    try {
      await link(partial, output);
    } catch (error) {
      if ((error as { code?: string }).code === "EEXIST") {
        throw new Error("Converted output must not already exist");
      }
      throw error;
    }
    outputCreated = true;
    await rm(partial, { force: true });

    const converted = await readFile(output);
    if (detectBackupFormat(converted) !== "gcm-v1") {
      throw new Error("Converted archive is not authenticated GCM");
    }
    const roundTrip = decryptGcm(converted, currentPassphrase);
    if (!roundTrip.equals(await readFile(decryptedArchive))) {
      throw new Error("Converted archive verification failed");
    }
    const verifyWorkspace = await mkdtemp(join(tmpdir(), "hau-legacy-verify-"));
    try {
      const convertedArchive = join(verifyWorkspace, "converted-payload.tar.gz");
      await writeFile(convertedArchive, roundTrip, { mode: 0o600 });
      const verified = await extractAndVerifyBackupArchive({
        archivePath: convertedArchive,
        workspace: verifyWorkspace,
        verifyScript: resolve("scripts/verify-backup.sh"),
        limits: archiveLimits(),
      });
      if ((await payloadManifestSha256(verified.payloadDir)) !== legacyManifest) {
        throw new Error("Converted archive payload verification failed");
      }
    } finally {
      await rm(verifyWorkspace, { recursive: true, force: true });
    }

    const metadata = {
      format: "hau-soc-legacy-conversion-v1",
      convertedArtifactName: basename(output),
      convertedChecksumSha256: await sha256File(output),
      sourceArtifactName: basename(input),
      sourceChecksumSha256: sourceSha256,
      sourceFormat: format,
      payloadManifestSha256: legacyManifest,
      approvalReference: provenance.approvalReference,
      convertedAt: new Date().toISOString(),
      encryption: "AES-256-GCM with scrypt-derived key",
      verification: "decrypt-and-payload-checksum-match",
    };
    try {
      await writeFile(`${output}.metadata.json`, `${JSON.stringify(metadata, null, 2)}\n`, {
        mode: 0o600,
        flag: "wx",
      });
    } catch (error) {
      await rm(output, { force: true });
      outputCreated = false;
      throw error;
    }
    completed = true;
    process.stdout.write(`${JSON.stringify(metadata)}\n`);
  } finally {
    await rm(partial, { force: true });
    await rm(workspace, { recursive: true, force: true });
    if (outputCreated && !completed) {
      await rm(output, { force: true });
      await rm(`${output}.metadata.json`, { force: true });
    }
    if (outputCreated && completed) {
      await chmod(output, 0o600).catch(() => undefined);
    }
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Legacy conversion failed";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
