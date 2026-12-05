import { afterEach, describe, expect, it, vi } from "vitest";

import { safePublicUrl } from "./template-utils";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("email template URL safety", () => {
  it("allows public HTTPS links in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(safePublicUrl("https://socbadging.hausoc.org/student/login")).toBe(
      "https://socbadging.hausoc.org/student/login",
    );
  });

  it("blocks localhost, loopback, private, and non-HTTPS links in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const value of [
      "http://localhost:3000/student/activate/token",
      "https://127.0.0.1/student/activate/token",
      "https://10.1.2.3/student/activate/token",
      "http://socbadging.hausoc.org/student/login",
    ]) {
      expect(safePublicUrl(value)).toBeNull();
    }
  });

  it("keeps local development links during non-production tests", () => {
    vi.stubEnv("NODE_ENV", "test");
    expect(safePublicUrl("http://localhost:3000/student/activate/token")).toBe(
      "http://localhost:3000/student/activate/token",
    );
  });
});
