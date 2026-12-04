import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

export const gcmMagic = Buffer.from("S8JGCM1\n");
export const legacyOpenSslMagic = Buffer.from("Salted__");
export const legacyCbcKdfIterations = 600_000;

export type BackupArtifactFormat =
  "gcm-v1" | "legacy-openssl-aes-256-cbc-pbkdf2-600000" | "unknown";

export function detectBackupFormat(data: Buffer): BackupArtifactFormat {
  if (data.length >= gcmMagic.length && data.subarray(0, gcmMagic.length).equals(gcmMagic)) {
    return "gcm-v1";
  }
  if (
    data.length >= legacyOpenSslMagic.length &&
    data.subarray(0, legacyOpenSslMagic.length).equals(legacyOpenSslMagic)
  ) {
    return "legacy-openssl-aes-256-cbc-pbkdf2-600000";
  }
  return "unknown";
}

export function encryptGcm(data: Buffer, passphrase: string): Buffer {
  if (!passphrase.trim()) throw new Error("Backup encryption passphrase is unavailable");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase.trim(), salt, 32);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([gcmMagic, salt, iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptGcm(data: Buffer, passphrase: string): Buffer {
  if (detectBackupFormat(data) !== "gcm-v1") {
    throw new Error("Unsupported or unauthenticated backup format");
  }
  if (data.length < 52) throw new Error("Unsupported or unauthenticated backup format");
  const salt = data.subarray(8, 24);
  const iv = data.subarray(24, 36);
  const tag = data.subarray(36, 52);
  const ciphertext = data.subarray(52);
  const key = scryptSync(passphrase.trim(), salt, 32);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
