import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";

import { loadFacultyResetNotificationKey } from "@/config/env";

const VERSION = "v1";
const AAD = Buffer.from("hau-soc:faculty-password-reset:v1", "utf8");
const IV_BYTES = 12;
const TAG_BYTES = 16;

const payloadSchema = z.object({
  temporaryPassword: z.string().min(20).max(200),
  resetToken: z.string().min(20).max(200),
  generation: z.number().int().nonnegative(),
  expiresAt: z.iso.datetime(),
  username: z.email(),
  facultyName: z.string().trim().min(1).max(191),
});

export type SensitiveFacultyResetPayload = z.infer<typeof payloadSchema>;

function key() {
  return loadFacultyResetNotificationKey(process.env);
}

export function encryptSensitiveFacultyResetPayload(input: SensitiveFacultyResetPayload): string {
  const payload = payloadSchema.parse(input);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(payload), "utf8")),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptSensitiveFacultyResetPayload(encoded: string): SensitiveFacultyResetPayload {
  const parts = encoded.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Encrypted reset payload is invalid");
  }
  const [, ivValue, tagValue, ciphertextValue] = parts;
  let iv: Buffer;
  let tag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(ivValue!, "base64url");
    tag = Buffer.from(tagValue!, "base64url");
    ciphertext = Buffer.from(ciphertextValue!, "base64url");
  } catch {
    throw new Error("Encrypted reset payload is invalid");
  }
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES || ciphertext.length === 0) {
    throw new Error("Encrypted reset payload is invalid");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return payloadSchema.parse(JSON.parse(plaintext.toString("utf8")));
  } catch {
    throw new Error("Encrypted reset payload is invalid");
  }
}
