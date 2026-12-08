import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./test-base";
import { chooseCourse } from "./course-combobox-helper";

type Fixture = Record<
  | "E2E_ADMIN_EMAIL"
  | "E2E_ADMIN_PASSWORD"
  | "E2E_FACULTY_EMAIL"
  | "E2E_FACULTY_PASSWORD"
  | "E2E_CLASS_ID",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/v1.1.2");
const suffix = `${Date.now()}`.slice(-7);
const courseCode = `V112-${suffix}`;
const courseTitle = `v1.1.2 Badge Editing ${suffix}`;
const badgeName = `Legacy Editable Badge ${suffix}`;
const artwork = resolve(process.cwd(), "public/images/hausoclogo.png");

async function expectNoDocumentOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

test.describe.serial("v1.1.2 targeted acceptance", () => {
  test("faculty selects and reviews bulk enrollment removal and welcome resend", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidence, { recursive: true });
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto(`/classes/${fixture.E2E_CLASS_ID}/students`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Bulk enrollment actions" })).toBeVisible();
    const table = page.getByRole("region", { name: "Class roster table" });
    await expect(table.locator("tbody tr").first()).toBeVisible();
    await expectNoDocumentOverflow(page);
    await page
      .getByRole("checkbox", { name: /Select .+/ })
      .first()
      .check();
    await expect(
      page.getByRole("region", { name: "Bulk enrollment actions" }).locator("strong").first(),
    ).toHaveText("4");
    await page.getByRole("button", { name: "Remove Selected" }).click();
    const removeDialog = page.getByRole("dialog");
    await expect(
      removeDialog.getByRole("heading", { name: /Remove 4 selected students/ }),
    ).toBeVisible();
    await expect(removeDialog.getByText("students affected", { exact: false })).toBeVisible();
    await expect(
      removeDialog.getByText("previously issued badges", { exact: false }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(evidence, `mod-01-remove-confirmation-${testInfo.project.name}.png`),
      fullPage: true,
    });
    await removeDialog.getByRole("button", { name: "Cancel" }).click();

    await page
      .getByRole("button", { name: /Resend welcome email to .+/ })
      .first()
      .click();
    const resendDialog = page.getByRole("dialog");
    await expect(
      resendDialog.getByText("single-use activation link", { exact: false }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(evidence, `mod-02-welcome-resend-${testInfo.project.name}.png`),
      fullPage: true,
    });
    await resendDialog.getByRole("button", { name: "Cancel" }).click();
  });

  test("faculty monitoring automatically shows owned classes", async ({ page }, testInfo) => {
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/monitoring");
    await expect(page.getByRole("heading", { name: "My Badge Issuance Monitoring" })).toBeVisible();
    await expect(page.getByText("My Classes", { exact: true })).toBeVisible();
    await expect(page.getByText("Assigned Badges", { exact: true })).toBeVisible();
    await expect(page.getByText("Badge Coverage", { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(evidence, `mod-04-faculty-monitoring-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });

  test("administrator monitoring remains institution-wide", async ({ page }, testInfo) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/monitoring");
    await expect(page.getByRole("heading", { name: "Badge Issuance Monitoring" })).toBeVisible();
    await expect(page.getByText("Monitored Classes")).toBeVisible();
    await page.screenshot({
      path: resolve(evidence, `mod-04-admin-monitoring-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });

  test("faculty edits a draft badge in the existing rich-text editor", async ({
    page,
  }, testInfo) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/catalog");
    const coursePanel = page.locator("details", { hasText: "Create Course" });
    await coursePanel.locator("summary").click();
    await coursePanel.getByLabel("Course Code").fill(courseCode);
    await coursePanel.getByLabel("Course Title").fill(courseTitle);
    await coursePanel.getByLabel("Description").fill("v1.1.2 badge editing course");
    await coursePanel.getByLabel(/Academic Programs/).fill("BS Computer Science");
    await coursePanel.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("Course created successfully.")).toBeVisible();

    await page.goto("/library");
    const panel = page.locator("details", { hasText: "Create Badge Definition" });
    await panel.locator("summary").click();
    await chooseCourse(panel, "Associated Course", courseCode);
    await panel.getByLabel("Badge Name").fill(badgeName);
    await panel.getByLabel("Description").fill("Legacy badge overview that can be reformatted");
    await panel.getByLabel("Competencies").fill("Debugging and testing");
    await panel
      .getByLabel("Assessment Criteria")
      .fill("Achievement one. Achievement one. Achievement two.");
    await panel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await panel.getByRole("button", { name: "Create Badge" }).click();
    await expect(page.getByRole("heading", { name: badgeName })).toBeVisible();

    const editPanel = page.locator("details", { hasText: "Edit Badge" });
    await expect(editPanel).toBeVisible();
    const criteria = editPanel.locator(".rich-text-field").last();
    const editor = criteria.getByLabel("Assessment Criteria");
    await editor.fill("Achievement one corrected");
    await editor.press("ControlOrMeta+A");
    await criteria.getByRole("button", { name: "Bulleted list" }).click();
    await editPanel.getByRole("button", { name: "Save Badge Draft" }).click();
    await expect(page.getByText("Badge draft updated.", { exact: false })).toBeVisible();
    await page.screenshot({
      path: resolve(evidence, `mod-03-badge-edit-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });
});
