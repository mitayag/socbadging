import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { chooseCourse } from "./course-combobox-helper";
import { expect, test } from "./test-base";

type Fixture = Record<
  "E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD" | "E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD",
  string
>;
const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/hotfixes/HF-03");
const suffix = `${Date.now()}`.slice(-8);
const startYear = 2300 + (Number(suffix) % 600);
const yearLabel = `${startYear}-${startYear + 1}`;
const termName = `Special Term ${suffix}`;
const classTitle = `HF-03 Trimestral ${suffix}`;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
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

test.describe.serial("HF-03 centralized academic catalog", () => {
  test.afterAll(async () => {
    const prisma = getE2ePrisma();
    const year = await prisma.academicYear.findUnique({ where: { label: yearLabel } });
    if (year) {
      const periods = await prisma.academicPeriod.findMany({
        where: { academicYearId: year.id },
        select: { id: true },
      });
      const periodIds = periods.map((period) => period.id);
      await prisma.academicCalendar.updateMany({
        where: { currentPeriodId: { in: periodIds } },
        data: { currentPeriodId: null },
      });
      await prisma.class.deleteMany({ where: { academicPeriodId: { in: periodIds } } });
      await prisma.academicPeriod.deleteMany({ where: { academicYearId: year.id } });
      await prisma.academicYear.delete({ where: { id: year.id } });
    }
    const term = await prisma.academicTerm.findFirst({ where: { name: termName } });
    if (term) {
      await prisma.academicPeriod.deleteMany({ where: { termId: term.id } });
      await prisma.academicTerm.delete({ where: { id: term.id } });
    }
  });

  test("Administrator manages years, terms, periods and independent current periods", async ({
    page,
  }) => {
    mkdirSync(evidence, { recursive: true });
    const project = test.info().project.name;

    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/academic-years");

    const addPanel = page.locator("details").filter({ hasText: "Add Academic Year" }).first();
    await addPanel.locator("summary").click();
    await addPanel.getByLabel("Starting Year").fill(String(startYear));
    await expect(addPanel.getByText(String(startYear + 1))).toBeVisible();
    await addPanel.getByRole("button", { name: "Add Academic Year" }).click();
    await expect(page.getByText("Academic year created successfully.")).toBeVisible({
      timeout: 15_000,
    });
    const yearRow = page.locator(".data-table tbody tr").filter({ hasText: yearLabel });
    await expect(yearRow).toHaveCount(1);
    await page.screenshot({ path: resolve(evidence, `academic-years-${project}.png`) });

    await yearRow.getByRole("link", { name: "View details" }).click();
    await expect(page).toHaveURL(/\/academic-years\//);
    await expect(page.locator(".data-table tbody tr")).toHaveCount(6);

    await page.getByRole("button", { name: "Set 1st Semester current" }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Set Current Period" }).click();
    await expect(page.getByText("Current academic period updated for that calendar.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(`${yearLabel} — 1st Semester`)).toBeVisible();

    await page.getByRole("button", { name: "Set 1st Trimester current" }).click();
    await expectDialogWithinViewport(page);
    await page.getByRole("dialog").getByRole("button", { name: "Set Current Period" }).click();
    await expect(page.getByText("Current academic period updated for that calendar.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(`${yearLabel} — 1st Trimester`)).toBeVisible();
    await page.screenshot({ path: resolve(evidence, `current-periods-${project}.png`) });

    await page.goto("/academic-terms");
    const termPanel = page.locator("details").filter({ hasText: "Add Academic Term" }).first();
    await termPanel.locator("summary").click();
    await termPanel
      .getByLabel("Academic Calendar")
      .selectOption({ label: "Semestral (SEMESTRAL)" });
    await termPanel.getByLabel("Term Name").fill(termName);
    await termPanel.getByLabel("Sequence").fill("4");
    await termPanel.getByRole("button", { name: "Add Academic Term" }).click();
    await expect(
      page.getByText("Academic term created and periods prepared for every academic year."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(termName)).toBeVisible();

    const summerRow = page.locator(".data-table tbody tr").filter({ hasText: "Summer / Midyear" });
    await summerRow.getByRole("button", { name: "Mark available" }).click();
    await expect(page.getByText("Academic term is available.")).toBeVisible({ timeout: 15_000 });
    await expect(summerRow).toContainText("AVAILABLE");
    await summerRow.getByRole("button", { name: "Mark unavailable" }).click();
    await expect(page.getByText("Academic term is unavailable for new selection.")).toBeVisible({
      timeout: 15_000,
    });
    await page.screenshot({ path: resolve(evidence, `academic-terms-${project}.png`) });
  });

  test("Faculty can only select calendar-compatible terms for classes", async ({ page }) => {
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/academic-years");
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/academic-terms");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("link", { name: "Academic Years" })).toHaveCount(0);
    await page.goto("/classes");

    const createPanel = page.locator("details").filter({ hasText: "Create Class" }).first();
    await createPanel.locator("summary").click();
    await chooseCourse(createPanel, "Associated Course", "E2E-CATALOG");
    await createPanel.getByLabel("Class Title").fill(classTitle);
    await createPanel.getByLabel("Section").fill("GRAD");

    await createPanel
      .getByLabel("Academic Calendar")
      .selectOption({ label: "Trimestral (TRIMESTRAL)" });
    const termSelect = createPanel.getByLabel("Academic Term");
    await expect(termSelect.locator("option", { hasText: "1st Semester" })).toHaveCount(0);
    await expect(termSelect.locator("option", { hasText: "1st Trimester" })).toHaveCount(1);
    await createPanel.getByLabel("Academic Year").selectOption({ label: yearLabel });
    await termSelect.selectOption({ label: "1st Trimester" });
    await createPanel.getByRole("button", { name: "Create Class" }).click();
    await expect(page.getByText("Class created successfully.")).toBeVisible({ timeout: 15_000 });

    const row = classRow(page, classTitle);
    await expect(row).toContainText("1st Trimester");
    await expect(row).toContainText(yearLabel);
    await expect(row).toContainText("TRIMESTRAL");

    await row.getByRole("button", { name: new RegExp(`^Edit .*${classTitle}`) }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expectDialogWithinViewport(page);
    await expect(dialog.getByLabel("Academic Calendar").locator("option:checked")).toHaveText(
      "Trimestral (TRIMESTRAL)",
    );
    await expect(dialog.getByLabel("Academic Year").locator("option:checked")).toHaveText(
      yearLabel,
    );
    await expect(dialog.getByLabel("Academic Term").locator("option:checked")).toHaveText(
      "1st Trimester",
    );
    await dialog.getByLabel("Academic Term").selectOption({ label: "2nd Trimester" });
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Class updated successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(classRow(page, classTitle)).toContainText("2nd Trimester");

    const updatedRow = classRow(page, classTitle);
    await updatedRow.getByRole("button", { name: new RegExp(`^Archive .*${classTitle}`) }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Archive Class" }).click();
    await expect(page.getByText("Class archived successfully.")).toBeVisible({ timeout: 15_000 });
    await page.goto("/classes/archived");
    const archivedRow = classRow(page, classTitle);
    await archivedRow.getByRole("button", { name: new RegExp(`^Delete .*${classTitle}`) }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete Class" }).click();
    await expect(page.getByText("Class deleted successfully.")).toBeVisible({ timeout: 15_000 });
  });
});
