import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.STAGEH_BASE_URL ?? "https://socbadging.hausoc.org";

if (process.env.PRODUCTION_E2E_AUTHORIZED !== "true") {
  throw new Error(
    "Production Playwright specs require explicit operator authorization. Set PRODUCTION_E2E_AUTHORIZED=true and the intended STAGEH_BASE_URL/credentials before running.",
  );
}

const productionUrl = new URL(baseURL);
if (
  ["127.0.0.1", "localhost", "::1"].includes(productionUrl.hostname) &&
  process.env.PRODUCTION_E2E_ALLOW_LOCAL !== "true"
) {
  throw new Error(
    "Refusing to run production-only specs against a local host. Set PRODUCTION_E2E_ALLOW_LOCAL=true only for an intentional local dry run.",
  );
}

export default defineConfig({
  testDir: "./e2e/production",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { outputFolder: "test-results/stageh-html", open: "never" }]],
  outputDir: "test-results/stageh",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["iPhone 13"] } },
  ],
});
