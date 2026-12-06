import { afterEach, describe, expect, it } from "vitest";

import {
  decryptSensitiveFacultyResetPayload,
  encryptSensitiveFacultyResetPayload,
} from "./sensitive-payload";

const payload = {
  temporaryPassword: "Temp-Password-For-Test-2026!",
  resetToken: "reset-token-that-is-long-enough-for-validation",
  generation: 4,
  expiresAt: new Date("2026-12-07T02:00:00Z").toISOString(),
  username: "faculty@example.test",
  facultyName: "Faculty Member",
};

const originalKey = process.env.FACULTY_RESET_NOTIFICATION_KEY;

afterEach(() => {
  process.env.FACULTY_RESET_NOTIFICATION_KEY = originalKey;
});

describe("sensitive faculty reset payload encryption", () => {
  it("round-trips without exposing plaintext at rest", () => {
    const encrypted = encryptSensitiveFacultyResetPayload(payload);
    expect(encrypted).not.toContain(payload.temporaryPassword);
    expect(encrypted).not.toContain(payload.resetToken);
    expect(decryptSensitiveFacultyResetPayload(encrypted)).toEqual(payload);
  });

  it("uses a fresh nonce for every encryption", () => {
    const first = encryptSensitiveFacultyResetPayload(payload);
    const second = encryptSensitiveFacultyResetPayload(payload);
    expect(first).not.toBe(second);
  });

  it("rejects tampering and a different key", () => {
    const encrypted = encryptSensitiveFacultyResetPayload(payload);
    const parts = encrypted.split(".");
    parts[3] = Buffer.from("tampered-ciphertext").toString("base64url");
    expect(() => decryptSensitiveFacultyResetPayload(parts.join("."))).toThrow();

    const other = encryptSensitiveFacultyResetPayload(payload);
    process.env.FACULTY_RESET_NOTIFICATION_KEY = Buffer.alloc(32, 0x11).toString("base64");
    expect(() => decryptSensitiveFacultyResetPayload(other)).toThrow();
  });
});
