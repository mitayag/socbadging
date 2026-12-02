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
