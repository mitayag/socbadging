import { describe, expect, it } from "vitest";

import { generateTemporaryPassword } from "./temporary-password";

describe("generateTemporaryPassword", () => {
  it("generates a 24-character password with mixed character classes", () => {
    const password = generateTemporaryPassword();
    expect(password).toHaveLength(24);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%^&*_+=-]/);
  });

  it("never repeats a generated credential and does not derive from identifiers", () => {
    const values = new Set(Array.from({ length: 200 }, () => generateTemporaryPassword()));
    expect(values.size).toBe(200);
    for (const value of values) {
      expect(value).not.toContain("faculty@example.test");
      expect(value).not.toContain("EMP-100");
    }
  });

  it("rejects lengths that violate the approved policy", () => {
    expect(() => generateTemporaryPassword(19)).toThrow();
    expect(() => generateTemporaryPassword(201)).toThrow();
  });
});
