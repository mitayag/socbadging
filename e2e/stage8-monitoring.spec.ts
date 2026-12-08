import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "./test-base";

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Record<"E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD", string>;

test("Administrator opens Badge Issuance Monitoring with scoped cards and exports", async ({
  page,
}, testInfo) => {
  mkdirSync(resolve(process.cwd(), "docs/evidence/stage-8/8g"), { recursive: true });
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  await page.goto("/monitoring");
  await expect(page.getByRole("heading", { name: "Badge Issuance Monitoring" })).toBeVisible();
  if (testInfo.project.name === "desktop") {
    await expect(
      page.getByRole("link", { name: "Badge Issuance Monitoring" }).first(),
    ).toBeVisible();
  }
  await expect(page.getByText("Monitored Classes")).toBeVisible();
  await expect(
    page.getByLabel("Monitoring summary").getByText("Coverage", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Export CSV" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Export XLSX" })).toBeVisible();
  await page.screenshot({
    path: resolve(
      process.cwd(),
      `docs/evidence/stage-8/8g/monitoring-${testInfo.project.name}.png`,
    ),
    fullPage: true,
  });
});
