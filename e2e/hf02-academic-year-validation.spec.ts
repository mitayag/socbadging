import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./test-base";

type Fixture = Record<"E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD", string>;
const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/hotfixes/HF-02");
const suffix = `${Date.now()}`.slice(-8);
const courseCode = `HF02-E2E-${suffix}`;
const classTitle = `HF-02 Academic Year ${suffix}`;
const academicYearMessage = "Enter two consecutive four-digit years, such as 2026-2027.";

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
  const row = classRow(page, courseCode);
  await row.getByRole("button", { name: new RegExp(`^Edit ${courseCode}`) }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe.serial("HF-02 academic year validation", () => {
  test("accepts, normalizes and saves 2026-2027 in create and edit flows", async ({ page }) => {
    mkdirSync(evidence, { recursive: true });
    const project = test.info().project.name;

    await login(page);
    await page.goto("/classes");

    const createPanel = page.locator("details").filter({ hasText: "Create Class" }).first();
    await createPanel.locator("summary").click();
    await createPanel.getByLabel("Course Code").fill(courseCode);
    await createPanel.getByLabel("Class Title").fill(classTitle);
    await createPanel.getByLabel("Section").fill("CS201");
    await createPanel.getByLabel("Term").fill("First Semester");
    await createPanel.getByLabel("Academic Year").fill("2026-2027");
    await createPanel.getByRole("button", { name: "Create Class" }).click();
    await expect(page.getByText("Class created successfully.")).toBeVisible({ timeout: 15_000 });

    const createdRow = classRow(page, courseCode);
    await expect(createdRow).toHaveCount(1);
    await expect(createdRow).toContainText("2026-2027");

    let dialog = await openEditDialog(page);
    await expectDialogWithinViewport(page);
    const yearInput = dialog.getByLabel("Academic Year");
    const browserState = await yearInput.evaluate((element: HTMLInputElement) => ({
      pattern: element.pattern,
      value: element.value,
      patternMismatch: element.validity.patternMismatch,
      valid: element.checkValidity(),
    }));
    expect(browserState.value).toBe("2026-2027");
    expect(browserState.pattern).not.toContain("\\\\");
    expect(browserState.patternMismatch).toBe(false);
    expect(browserState.valid).toBe(true);
    await page.screenshot({ path: resolve(evidence, `edit-dialog-${project}.png`) });

    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Class updated successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(classRow(page, courseCode)).toContainText("2026-2027");

    dialog = await openEditDialog(page);
    await dialog.getByLabel("Class Title").fill(`${classTitle} Updated`);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Class updated successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(classRow(page, courseCode)).toContainText(`${classTitle} Updated`);
    await expect(classRow(page, courseCode)).toContainText("2026-2027");

    dialog = await openEditDialog(page);
    await dialog.getByLabel("Class Title").fill(`${classTitle} Guard`);
    await dialog.getByLabel("Academic Year").fill("2026-2028");
    await expect(dialog.getByText(academicYearMessage)).toBeVisible();
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(academicYearMessage)).toBeVisible();
    await page.screenshot({ path: resolve(evidence, `invalid-academic-year-${project}.png`) });

    const invalidYear = dialog.getByLabel("Academic Year");
    await invalidYear.fill("2026\u20132027");
    await invalidYear.press("Tab");
    await expect(invalidYear).toHaveValue("2026-2027");
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Class updated successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(classRow(page, courseCode)).toContainText(`${classTitle} Guard`);
    await expect(classRow(page, courseCode)).toContainText("2026-2027");
    await page.screenshot({ path: resolve(evidence, `saved-academic-year-${project}.png`) });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const row = classRow(page, courseCode);
    await row.getByRole("button", { name: new RegExp(`^Archive ${courseCode}`) }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Archive Class" }).click();
    await expect(page.getByText("Class archived successfully.")).toBeVisible({ timeout: 15_000 });

    await page.goto("/classes/archived");
    const archivedRow = classRow(page, courseCode);
    await expect(archivedRow).toHaveCount(1);
    await archivedRow.getByRole("button", { name: new RegExp(`^Delete ${courseCode}`) }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Delete Class" }).click();
    await expect(page.getByText("Class deleted successfully.")).toBeVisible({ timeout: 15_000 });
  });
});
