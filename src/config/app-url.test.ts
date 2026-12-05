import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applicationUrlFor } from "./app-url";
import { assertApplicationUrl, isProductionSafePublicUrl } from "./public-origin";

const canonical = "https://socbadging.hausoc.org";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", canonical);
  vi.stubEnv("NEXT_PHASE", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("canonical application URL generation", () => {
  it("builds the production student activation link", () => {
    expect(applicationUrlFor("/student/activate/token-123")).toBe(
      `${canonical}/student/activate/token-123`,
    );
  });

  it("builds the production faculty activation link", () => {
    expect(applicationUrlFor("/faculty/activate/token-456")).toBe(
      `${canonical}/faculty/activate/token-456`,
    );
  });

  it("builds the production student recovery link", () => {
    expect(applicationUrlFor("/student/recover/token-789")).toBe(
      `${canonical}/student/recover/token-789`,
    );
  });

  it("builds the production student and faculty portal links", () => {
    expect(applicationUrlFor("/student/login")).toBe(`${canonical}/student/login`);
    expect(applicationUrlFor("/login")).toBe(`${canonical}/login`);
  });

  it("ignores spoofed Host and forwarded-host headers", () => {
    vi.stubEnv("HOST", "evil.example.test");
    vi.stubEnv("X_FORWARDED_HOST", "evil.example.test");
    expect(applicationUrlFor("/student/activate/token-123")).toBe(
      `${canonical}/student/activate/token-123`,
    );
  });

  it("keeps local development URLs working", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(applicationUrlFor("/student/recover/token-789")).toBe(
      "http://localhost:3000/student/recover/token-789",
    );
  });

  it("allows the build-time placeholder without weakening runtime production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(() =>
      assertApplicationUrl("http://localhost:3000", {
        nodeEnv: "production",
        isBuild: true,
      }),
    ).not.toThrow();
  });
});

describe("production application URL rejection", () => {
  it("rejects localhost, loopback, private, and link-local origins", () => {
    for (const value of [
      "http://localhost:3000",
      "https://localhost",
      "https://app.localhost",
      "https://127.0.0.1",
      "https://127.10.0.5",
      "https://[::1]",
      "https://10.0.0.5",
      "https://172.16.4.4",
      "https://192.168.1.20",
      "https://169.254.10.10",
      "https://100.64.0.10",
      "https://app.local",
      "https://app.internal",
      "https://build.test",
    ]) {
      expect(() => assertApplicationUrl(value, { nodeEnv: "production" })).toThrow();
    }
  });

  it("rejects plain HTTP in production", () => {
    expect(() =>
      assertApplicationUrl("http://socbadging.hausoc.org", { nodeEnv: "production" }),
    ).toThrow("HTTPS");
  });

  it("rejects credentials, paths, queries, and fragments", () => {
    for (const value of [
      "https://user:pass@socbadging.hausoc.org",
      "https://socbadging.hausoc.org/app",
      "https://socbadging.hausoc.org?x=1",
      "https://socbadging.hausoc.org#fragment",
    ]) {
      expect(() => assertApplicationUrl(value, { nodeEnv: "production" })).toThrow();
    }
  });

  it("validates email template links with the same production rules", () => {
    expect(isProductionSafePublicUrl(`${canonical}/student/activate/token`)).toBe(true);
    expect(isProductionSafePublicUrl("http://localhost:3000/student/activate/token")).toBe(false);
    expect(isProductionSafePublicUrl("http://socbadging.hausoc.org/student/login")).toBe(false);
    expect(isProductionSafePublicUrl("https://127.0.0.1/student/login")).toBe(false);
  });
});
