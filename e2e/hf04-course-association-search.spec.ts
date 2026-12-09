import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { selectAcademicPeriod } from "./class-period-helper";
import { chooseCourse } from "./course-combobox-helper";
import { expect, test } from "./test-base";

type Fixture = Record<
  | "E2E_ADMIN_EMAIL"
  | "E2E_ADMIN_PASSWORD"
  | "E2E_FACULTY_EMAIL"
  | "E2E_FACULTY_PASSWORD"
  | "E2E_NON_OWNER_EMAIL"
  | "E2E_NON_OWNER_PASSWORD",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidenceDir = resolve(process.cwd(), "docs/evidence/hotfixes/HF-04");
const suffix = `${Date.now()}`.slice(-7);
const badgeName = `Ethical Hacking Fundamentals ${suffix}`;

function courseCodeFor(project: string) {
  return project === "desktop" ? "6ETHACKING" : `6ETHACKING-${project.toUpperCase()}`;
}

function courseTitleFor(project: string) {
  return project === "desktop" ? "Ethical Hacking" : `Ethical Hacking ${project}`;
}

function classCodeFor(project: string) {
  return `E2E-${project === "desktop" ? "D" : "M"}-${suffix}`;
}
const artwork = resolve(process.cwd(), "public/images/hausoclogo.png");

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function expectWithinViewport(page: Page, locator: ReturnType<Page["locator"]>) {
  const viewport = page.viewportSize()!;
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-0.5);
  expect(box!.y).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);
}

test.describe.serial("HF-04 badge proposal course association and search", () => {
  test("administrator creates the missing 6ETHACKING centralized course", async ({ page }) => {
    mkdirSync(evidenceDir, { recursive: true });
    const project = test.info().project.name;
    const courseCode = courseCodeFor(project);
    const courseTitle = courseTitleFor(project);
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);

    await page.goto("/catalog");
    const panel = page.locator("details", { hasText: "Create Course" });
    await panel.locator("summary").click();
    await panel.getByLabel("Course Code").fill(courseCode);
    await panel.getByLabel("Course Title").fill(courseTitle);
    await panel.getByLabel("Description").fill("HF-04 centralized ethical hacking course");
    await panel.getByLabel(/Academic Programs/).fill("BS Computer Science");
    await panel.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("Course created successfully.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("row", { name: new RegExp(courseCode) })).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `catalog-course-${project}.png`),
      fullPage: true,
    });
  });

  test("faculty associates a new class with the centralized course", async ({ page }) => {
    const project = test.info().project.name;
    const courseCode = courseCodeFor(project);
    const courseTitle = courseTitleFor(project);
    const classCode = classCodeFor(project);
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/classes");

    const panel = page.locator("details", { hasText: "Create Class" }).first();
    await panel.locator("summary").click();
    await panel.getByLabel("Class Code").fill(classCode);
    await chooseCourse(panel, "Course Code", courseCode);
    await expect(panel.getByLabel("Course Title")).toHaveValue(courseTitle);
    await panel.getByLabel("Section").fill("EH1");
    await selectAcademicPeriod(panel);
    await panel.getByRole("button", { name: "Create Class" }).click();
    await expect(page.getByText("Class created successfully.")).toBeVisible({ timeout: 15_000 });

    const row = page.locator(".class-table tbody tr").filter({ hasText: classCode });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(courseCode);
    await expect(row).toContainText(courseTitle);

    await row.getByRole("button", { name: new RegExp(`^Edit ${classCode}`) }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Class Code")).toHaveValue(classCode);
    await expect(dialog.getByRole("combobox", { name: "Course Code" })).toHaveValue(
      new RegExp(`${courseCode} — ${courseTitle}`),
    );
    await expect(dialog.getByLabel("Course Title")).toHaveValue(courseTitle);
    await expectWithinViewport(page, dialog);
    await page.screenshot({
      path: resolve(evidenceDir, `edit-class-course-${project}.png`),
      fullPage: true,
    });
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });

  test("proposal selector searches by code, title and partial keyword", async ({ page }) => {
    const project = test.info().project.name;
    const courseCode = courseCodeFor(project);
    const courseTitle = courseTitleFor(project);
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/library?scope=mine");
    const panel = page.locator("details", { hasText: "Propose a Badge" });
    await panel.locator("summary").click();

    const combobox = panel.getByRole("combobox", { name: "Associated Course" });
    await combobox.click();

    await combobox.fill("6ETHACKING");
    await expect(panel.getByRole("option", { name: new RegExp(courseCode) })).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `search-by-code-${project}.png`),
      fullPage: true,
    });

    await combobox.fill("Ethical Hacking");
    await expect(panel.getByRole("option", { name: new RegExp(courseTitle) })).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `search-by-title-${project}.png`),
      fullPage: true,
    });

    await combobox.fill("hack");
    await expect(panel.getByRole("option", { name: new RegExp(courseTitle) })).toBeVisible();
    await expect(panel.getByRole("option", { name: /IoT Security/ })).toHaveCount(0);

    await combobox.fill("no-such-course");
    await expect(panel.getByText("No courses match your search.")).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `search-no-results-${project}.png`),
      fullPage: true,
    });

    await chooseCourse(panel, "Associated Course", courseCode);
    await expect(combobox).toHaveValue(new RegExp(`${courseCode} — ${courseTitle}`));
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("faculty submits a proposal for the correct centralized course", async ({ page }) => {
    const project = test.info().project.name;
    const courseCode = courseCodeFor(project);
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/library?scope=mine");
    const panel = page.locator("details", { hasText: "Propose a Badge" });
    await panel.locator("summary").click();
    await chooseCourse(panel, "Associated Course", courseCode);
    await panel.getByLabel("Name", { exact: true }).fill(badgeName);
    await panel.getByLabel("Description").fill("Fundamentals of ethical hacking and testing");
    await panel.getByLabel("Criteria").fill("Complete the ethical hacking rubric");
    await panel
      .getByLabel("Skills, Comma-Separated")
      .fill("Reconnaissance, exploitation, reporting");
    await panel.getByLabel("Alignment Name").fill("SOC Ethical Hacking Outcomes");
    await panel.getByLabel("Alignment URL").fill("https://example.test/ethical-hacking");
    await panel.getByLabel("Expiration Days (Optional)").fill("365");
    await panel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await panel.getByRole("button", { name: "Create Proposal" }).click();

    await expect(page.getByRole("heading", { name: badgeName })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(courseCode).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve & Publish" })).toHaveCount(0);
    await page.screenshot({
      path: resolve(evidenceDir, `proposal-created-${project}.png`),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("Badge version submitted for approval.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Pending Approval").first()).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `proposal-submitted-${project}.png`),
      fullPage: true,
    });
  });

  test("faculty without an associated class cannot see or select the course", async ({ page }) => {
    await login(page, fixture.E2E_NON_OWNER_EMAIL, fixture.E2E_NON_OWNER_PASSWORD);
    await page.goto("/library?scope=mine");
    await expect(
      page.getByText(/No eligible courses are linked to your classes yet/),
    ).toBeVisible();
    await expect(page.locator("details", { hasText: "Propose a Badge" })).toHaveCount(0);
  });
});
