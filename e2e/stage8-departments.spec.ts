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

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.serial("Stage 8 department management", () => {
  test("creates, searches, edits, archives, restores and deletes departments", async ({ page }) => {
    await login(page);
    await page.goto("/departments");
    await expect(page.getByRole("heading", { name: "Departments" })).toBeVisible();

    const createPanel = page.locator("details", { hasText: "Create Department" });
    await createPanel.locator("summary").click();
    await createPanel.getByLabel("Department Name").fill(`Stage 8 Department ${suffix}`);
    await createPanel.getByLabel("Department Code").fill(`S8-${suffix}`);
    await createPanel.getByLabel("Description").fill("Stage 8 end-to-end department");
    await createPanel.getByRole("button", { name: "Create Department" }).click();
    await expect(page.getByText("Department created successfully.")).toBeVisible();

    await page.getByPlaceholder("Search name, code or description").fill(`S8-${suffix}`);
    await page.getByRole("button", { name: "Filter" }).click();
    const row = page.getByRole("row", { name: new RegExp(`S8-${suffix}`) }).first();
    await expect(row).toBeVisible();

    await row.getByText("Edit", { exact: true }).click();
    await row.getByLabel("Department Name").fill(`Stage 8 Department Edited ${suffix}`);
    await row.getByRole("button", { name: "Save Department" }).click();
    await expect(page.getByText("Department updated successfully.")).toBeVisible();

    const editedRow = page.getByRole("row", { name: new RegExp(`S8-${suffix}`) }).first();
    await editedRow.getByRole("button", { name: "Archive" }).click();
    await page.getByRole("button", { name: "Archive Department" }).click();
    await expect(page.getByText("Department archived.")).toBeVisible();

    const archivedRow = page.getByRole("row", { name: new RegExp(`S8-${suffix}`) }).first();
    await archivedRow.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("Department restored.")).toBeVisible();

    const restoreRow = page.getByRole("row", { name: new RegExp(`S8-${suffix}`) }).first();
    await restoreRow.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete Department" }).click();
    await expect(page.getByText("Department deleted.")).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(`S8-${suffix}`) })).toHaveCount(0);
  });

  test("blocks faculty from department management", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Institutional Email").fill(fixture.E2E_FACULTY_EMAIL);
    await page.getByLabel("Password").fill(fixture.E2E_FACULTY_PASSWORD);
    await page.getByRole("button", { name: "Sign In Securely" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/departments");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Departments" })).toHaveCount(0);
  });
});
