import { defineConfig, devices } from "@playwright/test";

process.env.FACULTY_RESET_NOTIFICATION_KEY ??= Buffer.alloc(32, 0x42).toString("base64");

const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const testDatabaseUrl = process.env.E2E_DATABASE_URL ?? process.env.TEST_DATABASE_URL;

export default defineConfig({
  testDir: "./e2e",
  // Production-only acceptance/smoke specs live under e2e/production and must
  // only run through playwright.production.config.ts with explicit operator
  // authorization. They are never selected by the local regression suite.
  testIgnore: ["production/**"],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  fullyParallel: false,
  // The public rate limiter is intentionally process-global. Keep projects
  // sequential so their shared disposable fixture remains deterministic.
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [["list"], ["html", { outputFolder: "test-results/local-html", open: "never" }]],
  outputDir: "test-results/local",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["iPhone 13"] } },
  ],
  webServer: testDatabaseUrl
    ? {
        command: "tsx e2e/start-phase8-server.ts",
        url: `${baseURL}/api/health`,
        reuseExistingServer: false,
        timeout: 180_000,
        env: {
          ...process.env,
          TEST_DATABASE_URL: testDatabaseUrl,
          E2E_DATABASE_URL: testDatabaseUrl,
        },
      }
    : undefined,
});
