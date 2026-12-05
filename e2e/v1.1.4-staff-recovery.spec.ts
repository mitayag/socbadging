import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./test-base";

const evidence = resolve(process.cwd(), "docs/evidence/v1.1.4");

async function expectNoDocumentOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe.serial("v1.1.4 staff password recovery", () => {
  test("staff login exposes recovery and the recovery pages stay responsive", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidence, { recursive: true });

    await page.goto("/login");
    const forgot = page.getByRole("link", { name: "Forgot password?" });
    await expect(forgot).toBeVisible();
    await expect(forgot).toHaveAttribute("href", "/recover");
    await expectNoDocumentOverflow(page);

    await forgot.click();
    await expect(page).toHaveURL(/\/recover$/);
    await expect(page.getByRole("heading", { name: "Recover Staff Access" })).toBeVisible();
    await expect(page.getByLabel("Institutional Email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send Reset Email" })).toBeVisible();
    await expectNoDocumentOverflow(page);
    await page.screenshot({
      path: resolve(evidence, `staff-recovery-${testInfo.project.name}.png`),
      fullPage: true,
    });

    await page.goto("/recover/invalid-token");
    await expect(
      page.getByText("This recovery link is invalid, expired, or already used."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Request a new recovery link" })).toBeVisible();
    await expectNoDocumentOverflow(page);
  });
});
