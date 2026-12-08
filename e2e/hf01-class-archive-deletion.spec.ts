import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { selectAcademicPeriod } from "./class-period-helper";
import { chooseCourse } from "./course-combobox-helper";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD", string>;
const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/hotfixes/HF-01");
const suffix = `${Date.now()}`.slice(-8);
const classTitle = `HF-01 Lifecycle ${suffix}`;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_FACULTY_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_FACULTY_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

function activeRow(page: Page, text: string) {
  return page.locator(".class-table tbody tr").filter({ hasText: text });
}

async function expectDialogWithinViewport(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const viewport = page.viewportSize()!;
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-0.5);
  expect(box!.y).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);
}

test.describe.serial("HF-01 class archive, restore and deletion", () => {
  test("lists active classes only and manages archive, restore and eligible deletion", async ({
    page,
  }) => {
    mkdirSync(evidence, { recursive: true });
    const project = test.info().project.name;
    await login(page);
    await page.goto("/classes");

    await expect(page.getByRole("link", { name: "Archived Classes" }).first()).toBeVisible();
    await expect(page.getByLabel("Class status")).toHaveCount(0);

    const createPanel = page.locator("details").filter({ hasText: "Create Class" }).first();
    await createPanel.locator("summary").click();
    await chooseCourse(createPanel, "Associated Course", "E2E-CATALOG");
    await createPanel.getByLabel("Class Title").fill(classTitle);
    await createPanel.getByLabel("Section").fill("A");
    await selectAcademicPeriod(createPanel);
    await createPanel.getByRole("button", { name: "Create Class" }).click();
    await expect(page.getByText("Class created successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(activeRow(page, classTitle)).toHaveCount(1);

    await page.goto("/classes/archived");
    await expect(activeRow(page, classTitle)).toHaveCount(0);
    await page.screenshot({ path: resolve(evidence, `archived-empty-${project}.png`) });

    await page.goto("/classes");
    const row = activeRow(page, classTitle);
    await row.getByRole("button", { name: new RegExp(`^Archive .*${classTitle}`) }).click();
    await expectDialogWithinViewport(page);
    await page.screenshot({ path: resolve(evidence, `archive-dialog-${project}.png`) });
    await page.getByRole("dialog").getByRole("button", { name: "Archive Class" }).click();
    await expect(page.getByText("Class archived successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(activeRow(page, classTitle)).toHaveCount(0);

    await page.getByRole("link", { name: "Archived Classes" }).first().click();
    await expect(page).toHaveURL(/\/classes\/archived$/);
    const archivedRow = activeRow(page, classTitle);
    await expect(archivedRow).toHaveCount(1);
    await expect(archivedRow).toContainText("0");
    await page.screenshot({ path: resolve(evidence, `archived-list-${project}.png`) });

    await archivedRow.getByRole("button", { name: new RegExp(`^Restore .*${classTitle}`) }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Restore Class" }).click();
    await expect(page.getByText("Class restored successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(activeRow(page, classTitle)).toHaveCount(0);

    await page.goto("/classes");
    const restoredRow = activeRow(page, classTitle);
    await expect(restoredRow).toHaveCount(1);
    await restoredRow.getByRole("button", { name: new RegExp(`^Delete .*${classTitle}`) }).click();
    await expectDialogWithinViewport(page);
    await page.screenshot({ path: resolve(evidence, `delete-dialog-${project}.png`) });
    await page.getByRole("dialog").getByRole("button", { name: "Delete Class" }).click();
    await expect(page.getByText("Class deleted successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(activeRow(page, classTitle)).toHaveCount(0);

    await page.goto("/classes/archived");
    await expect(activeRow(page, classTitle)).toHaveCount(0);

    await page.goto("/classes");
    const issuedClassRow = activeRow(page, "E2E-600");
    const blockedDelete = issuedClassRow.getByRole("button", {
      name: /Delete E2E-600.*cannot be deleted/i,
    });
    await expect(blockedDelete).toBeDisabled();
    await expect(blockedDelete).toHaveAttribute("title", /Archive the class instead/);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: resolve(evidence, `active-list-${project}.png`) });
  });
});
