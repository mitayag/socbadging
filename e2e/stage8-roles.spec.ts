import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./test-base";

type Fixture = Record<
  "E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD" | "E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const suffix = `${Date.now()}`.slice(-7);
const roleName = `Stage 8 Reviewer ${suffix}`;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.serial("Stage 8 roles and permissions", () => {
  test("administrator creates a delegated role and assigns it to faculty", async ({ page }) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/roles-permissions");
    await expect(page.getByRole("heading", { name: "Roles & Permissions" })).toBeVisible();

    const createPanel = page.locator("details", { hasText: "Create Custom Role" });
    await createPanel.locator("summary").click();
    await createPanel.getByLabel("Role Name").fill(roleName);
    await createPanel.getByLabel("Slug (optional)").fill(`stage8-reviewer-${suffix}`);
    await createPanel.getByLabel("Review badge proposals").check();
    await createPanel.getByRole("button", { name: "Create Role" }).click();
    await expect(page.getByText("Role created successfully.")).toBeVisible();

    const assignPanel = page.locator("details", { hasText: "Assign Delegated Role" });
    await assignPanel.locator("summary").click();
    const facultySelect = assignPanel.locator('select[name="userId"]');
    const facultyLabel = (
      await facultySelect
        .locator("option")
        .filter({ hasText: fixture.E2E_FACULTY_EMAIL })
        .textContent()
    )?.trim();
    if (!facultyLabel) throw new Error("Faculty option not found");
    await facultySelect.selectOption({ label: facultyLabel });
    await assignPanel.locator('select[name="roleId"]').selectOption({ label: roleName });
    await assignPanel.locator('select[name="scope"]').selectOption("SCHOOL");
    await assignPanel.getByRole("button", { name: "Assign Role" }).click();
    await expect(page.getByText("Role assigned successfully.")).toBeVisible();
    await expect(
      page.getByRole("row", { name: new RegExp(`${fixture.E2E_FACULTY_EMAIL}.*${roleName}`) }),
    ).toBeVisible();
  });

  test("delegated faculty receives the review queue but not role administration", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
      await page.goto("/library?scope=queue");
      await expect(page.getByRole("heading", { name: "Badge Approval Queue" })).toBeVisible();
      await page.goto("/roles-permissions");
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("heading", { name: "Roles & Permissions" })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
