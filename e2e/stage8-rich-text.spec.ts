import { mkdirSync, readFileSync } from "node:fs";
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
const courseCode = `S8D-${suffix}`;
const courseTitle = `Stage 8D Rich Text ${suffix}`;
const badgeName = `Rich Badge ${suffix}`;
const draftName = `Delete Me ${suffix}`;
const artwork = resolve(process.cwd(), "public/images/hausoclogo.png");
const evidenceDir = resolve(process.cwd(), "docs/evidence/stage-8/8d");

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function openCreateBadge(page: Page) {
  await page.goto("/library");
  const panel = page.locator("details", { hasText: "Create Badge Definition" });
  await panel.locator("summary").click();
  await panel
    .getByLabel("Associated Course")
    .selectOption({ label: `${courseCode} · ${courseTitle}` });
  await panel.getByLabel("Grading Period").fill("Prelim");
  return panel;
}

test.describe.serial("Stage 8D rich text and draft lifecycle", () => {
  test("Administrator creates formatted badge content and deletes an eligible draft", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidenceDir, { recursive: true });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);

    await page.goto("/catalog");
    const coursePanel = page.locator("details", { hasText: "Create Course" });
    await coursePanel.locator("summary").click();
    await coursePanel.getByLabel("Course Code").fill(courseCode);
    await coursePanel.getByLabel("Course Title").fill(courseTitle);
    await coursePanel.getByLabel("Description").fill("Stage 8D rich text course");
    await coursePanel.getByLabel(/Academic Programs/).fill("BS Computer Science");
    await coursePanel.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("Course created successfully.")).toBeVisible();

    const badgePanel = await openCreateBadge(page);
    await badgePanel.getByLabel("Badge Name").fill(badgeName);
    const descriptionField = badgePanel.locator(".rich-text-field").first();
    const description = descriptionField.getByLabel("Description");
    await description.fill("Badge overview");
    await description.press("ControlOrMeta+A");
    await descriptionField.getByRole("button", { name: "Heading 2" }).click();
    const competenciesField = badgePanel.locator(".rich-text-field").nth(1);
    const competencies = competenciesField.getByLabel("Competencies");
    await competencies.fill("Testing");
    await competencies.press("ControlOrMeta+A");
    await competenciesField.getByRole("button", { name: "Bulleted list" }).click();
    await badgePanel.getByLabel("Assessment Criteria").fill("Build and test a working application");
    await badgePanel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await badgePanel.getByRole("button", { name: "Create Badge" }).click();
    await expect(page.getByRole("heading", { name: badgeName })).toBeVisible();

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("Badge version submitted for approval.")).toBeVisible();
    await page.getByRole("button", { name: "Approve & Publish" }).click();
    await expect(page.getByText("Approval decision recorded.")).toBeVisible();
    await page.getByText("View", { exact: true }).click();
    await expect(page.locator(".rich-text-rendered h2").first()).toHaveText("Badge overview");
    await expect(page.locator(".rich-text-rendered li").first()).toContainText("Testing");
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.screenshot({
      path: resolve(evidenceDir, `rich-text-detail-${testInfo.project.name}.png`),
      fullPage: true,
    });

    const draftPanel = await openCreateBadge(page);
    await draftPanel.getByLabel("Badge Name").fill(draftName);
    await draftPanel.getByLabel("Description").fill("Temporary draft for deletion test");
    await draftPanel.getByLabel("Competencies").fill("Temporary competency");
    await draftPanel
      .getByLabel("Assessment Criteria")
      .fill("Temporary assessment criteria for deletion");
    await draftPanel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await draftPanel.getByRole("button", { name: "Create Badge" }).click();
    await expect(page.getByRole("heading", { name: draftName })).toBeVisible();
    await page.getByRole("button", { name: "Delete Draft" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete Draft" }).click();
    await expect(page).toHaveURL(/\/library\?notice=draft-deleted/);
    await expect(page.getByText("Draft badge definition deleted.")).toBeVisible();
    await expect(page.getByRole("heading", { name: draftName })).toHaveCount(0);
  });
});

test("rich text toolbar supports the required formatting and preview", async ({ page }) => {
  const toolbarSuffix = `${Date.now()}`.slice(-7);
  const toolbarCourse = `S8D-T-${toolbarSuffix}`;
  const toolbarTitle = `Stage 8D Toolbar ${toolbarSuffix}`;
  await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
  await page.goto("/catalog");
  const coursePanel = page.locator("details", { hasText: "Create Course" });
  await coursePanel.locator("summary").click();
  await coursePanel.getByLabel("Course Code").fill(toolbarCourse);
  await coursePanel.getByLabel("Course Title").fill(toolbarTitle);
  await coursePanel.getByLabel("Description").fill("Toolbar course");
  await coursePanel.getByLabel(/Academic Programs/).fill("BS Computer Science");
  await coursePanel.getByRole("button", { name: "Create Course" }).click();
  await expect(page.getByText("Course created successfully.")).toBeVisible();

  await page.goto("/library");
  const panel = page.locator("details", { hasText: "Create Badge Definition" });
  await panel.locator("summary").click();
  await panel
    .getByLabel("Associated Course")
    .selectOption({ label: `${toolbarCourse} · ${toolbarTitle}` });
  await panel.getByLabel("Badge Name").fill(`Toolbar Badge ${toolbarSuffix}`);
  await panel.getByLabel("Grading Period").fill("Prelim");

  const descriptionField = panel.locator(".rich-text-field").nth(0);
  const description = descriptionField.getByLabel("Description");
  await description.fill("Formatted sample");
  await description.press("ControlOrMeta+A");
  for (const name of ["Bold", "Italic", "Underline", "Strikethrough"]) {
    await descriptionField.getByRole("button", { name }).click();
  }
  await descriptionField.getByLabel("Font family").selectOption("Georgia");
  await descriptionField.getByLabel("Font size").selectOption("24px");
  await descriptionField.getByRole("button", { name: "Highlight" }).click();
  await descriptionField.getByRole("button", { name: "Align center" }).click();
  await descriptionField.locator('input[type="color"]').evaluate((input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, "#b42318");
  await descriptionField.getByRole("button", { name: "Heading 2" }).click();
  await description.click();
  await description.press("ControlOrMeta+End");
  await description.press("Enter");
  await description.type("Centered paragraph");
  await descriptionField.getByRole("button", { name: "Align center" }).click();
  await descriptionField.getByRole("button", { name: "Increase indent" }).click();
  await description.click();
  await description.press("ControlOrMeta+End");
  await description.press("Enter");
  await description.type("Example link");
  await description.press("Shift+Home");
  page.once("dialog", (dialog) => dialog.accept("https://example.test/resource"));
  await descriptionField.getByRole("button", { name: "Link" }).click();
  await description.click();
  await description.press("ControlOrMeta+End");
  await description.press("Enter");
  await descriptionField.getByRole("button", { name: "Insert table" }).click();

  const descriptionHtml = await descriptionField.locator('input[name="description"]').inputValue();
  expect(descriptionHtml).toContain("<h2");
  expect(descriptionHtml).toContain("<strong>");
  expect(descriptionHtml).toContain("<em>");
  expect(descriptionHtml).toContain("<u>");
  expect(descriptionHtml).toContain("<s>");
  expect(descriptionHtml).toContain("font-family: Georgia");
  expect(descriptionHtml).toContain("font-size: 24px");
  expect(descriptionHtml).toContain("text-align: center");
  expect(descriptionHtml).toContain("margin-left:");
  expect(descriptionHtml).toContain('href="https://example.test/resource"');
  expect(descriptionHtml).toContain("<table");

  const competenciesField = panel.locator(".rich-text-field").nth(1);
  const competencies = competenciesField.getByLabel("Competencies");
  await competencies.fill("First item");
  await competencies.press("Enter");
  await competencies.type("Nested item");
  await competencies.press("ControlOrMeta+A");
  await competenciesField.getByRole("button", { name: "Bulleted list" }).click();
  await competencies.click();
  await competencies.press("ControlOrMeta+End");
  await competenciesField.getByRole("button", { name: "Nest list item", exact: true }).click();
  const competenciesHtml = await competenciesField
    .locator('input[name="competencies"]')
    .inputValue();
  expect(competenciesHtml).toContain("<ul>");
  expect(competenciesHtml.match(/<li/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

  const assessmentField = panel.locator(".rich-text-field").nth(2);
  const assessment = assessmentField.getByLabel("Assessment Criteria");
  await assessment.fill("Ordered item");
  await assessment.press("Enter");
  await assessment.type("Second ordered item");
  await assessment.press("ControlOrMeta+A");
  await assessmentField.getByRole("button", { name: "Numbered list" }).click();
  const assessmentHtml = await assessmentField
    .locator('input[name="assessmentCriteria"]')
    .inputValue();
  expect(assessmentHtml).toContain("<ol>");

  await descriptionField.getByRole("button", { name: "Preview" }).click();
  await expect(descriptionField.locator(".rich-text-editor-preview")).toBeVisible();
  await expect(descriptionField.locator(".rich-text-editor-preview h2")).toContainText(
    "Formatted sample",
  );
  await descriptionField.getByRole("button", { name: "Preview" }).click();
});
