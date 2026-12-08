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
const evidence = resolve(process.cwd(), "docs/evidence/hotfixes/HF-02");
const suffix = `${Date.now()}`.slice(-8);
const classTitle = `HF-02 Academic Year ${suffix}`;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_FACULTY_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_FACULTY_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

function classRow(page: Page, text: string) {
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

async function openEditDialog(page: Page) {
  const row = classRow(page, classTitle);
  await row.getByRole("button", { name: new RegExp(`^Edit .*${classTitle}`) }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe.serial("HF-02 academic year validation", () => {
  test("accepts, preserves and edits a centralized 2026-2027 academic period", async ({ page }) => {
    mkdirSync(evidence, { recursive: true });
    const project = test.info().project.name;

    await login(page);
    await page.goto("/classes");

    const createPanel = page.locator("details").filter({ hasText: "Create Class" }).first();
    await createPanel.locator("summary").click();
    await chooseCourse(createPanel, "Associated Course", "E2E-CATALOG");
    await createPanel.getByLabel("Class Title").fill(classTitle);
    await createPanel.getByLabel("Section").fill("CS201");
    await selectAcademicPeriod(createPanel);
    await createPanel.getByRole("button", { name: "Create Class" }).click();
    await expect(page.getByText("Class created successfully.")).toBeVisible({ timeout: 15_000 });

    const createdRow = classRow(page, classTitle);
    await expect(createdRow).toHaveCount(1);
    await expect(createdRow).toContainText("1st Semester");
    await expect(createdRow).toContainText("2026-2027");

    let dialog = await openEditDialog(page);
    await expectDialogWithinViewport(page);
    await expect(dialog.getByLabel("Academic Calendar")).toHaveValue(/.+/);
    await expect(dialog.getByLabel("Academic Year")).toHaveValue(/.+/);
    await expect(dialog.getByLabel("Academic Term")).toHaveValue(/.+/);
    await page.screenshot({ path: resolve(evidence, `period-dialog-${project}.png`) });

    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Class updated successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(classRow(page, classTitle)).toContainText("1st Semester");

    dialog = await openEditDialog(page);
    await dialog.getByLabel("Class Title").fill(`${classTitle} Updated`);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Class updated successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(classRow(page, classTitle)).toContainText(`${classTitle} Updated`);
    await expect(classRow(page, classTitle)).toContainText("2026-2027");
    await page.screenshot({ path: resolve(evidence, `saved-period-${project}.png`) });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const row = classRow(page, classTitle);
    await row.getByRole("button", { name: new RegExp(`^Archive .*${classTitle}`) }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Archive Class" }).click();
    await expect(page.getByText("Class archived successfully.")).toBeVisible({ timeout: 15_000 });

    await page.goto("/classes/archived");
    const archivedRow = classRow(page, classTitle);
    await expect(archivedRow).toHaveCount(1);
    await archivedRow.getByRole("button", { name: new RegExp(`^Delete .*${classTitle}`) }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Delete Class" }).click();
    await expect(page.getByText("Class deleted successfully.")).toBeVisible({ timeout: 15_000 });
  });
});
