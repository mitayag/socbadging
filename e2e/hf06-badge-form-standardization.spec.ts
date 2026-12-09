import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { selectAcademicPeriod } from "./class-period-helper";
import { chooseCourse } from "./course-combobox-helper";
import { expect, test } from "./test-base";

type Fixture = Record<
  "E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD" | "E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidenceDir = resolve(process.cwd(), "docs/evidence/hotfixes/HF-06");
const artwork = resolve(process.cwd(), "public/images/hausoclogo.png");
const suffix = `${Date.now()}`.slice(-7);

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

test.describe.serial("HF-06 badge form content and label standardization", () => {
  test("faculty proposal uses the standardized badge template fields", async ({ page }) => {
    mkdirSync(evidenceDir, { recursive: true });
    const project = test.info().project.name;
    const courseCode = `HF06-${project === "desktop" ? "D" : "M"}-${suffix}`;
    const courseTitle = `HF-06 Standardized Badge Course ${project}`;
    const classCode = `HF06-${project === "desktop" ? "D" : "M"}-${suffix}`;
    const badgeName = `HF-06 Standardized Badge ${project} ${suffix}`;

    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/catalog");
    const coursePanel = page.locator("details", { hasText: "Create Course" });
    await coursePanel.locator("summary").click();
    await coursePanel.getByLabel("Course Code").fill(courseCode);
    await coursePanel.getByLabel("Course Title").fill(courseTitle);
    await coursePanel.getByLabel("Description").fill("HF-06 badge form course");
    await coursePanel.getByLabel(/Academic Programs/).fill("BS Computer Science");
    await coursePanel.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("Course created successfully.")).toBeVisible({ timeout: 15_000 });

    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/classes");
    const classPanel = page.locator("details", { hasText: "Create Class" }).first();
    await classPanel.locator("summary").click();
    await classPanel.getByLabel("Class Code").fill(classCode);
    await chooseCourse(classPanel, "Course Code", courseCode);
    await classPanel.getByLabel("Section").fill("HF6");
    await selectAcademicPeriod(classPanel);
    await classPanel.getByRole("button", { name: "Create Class" }).click();
    await expect(page.getByText("Class created successfully.")).toBeVisible({ timeout: 15_000 });

    await page.goto("/library?scope=mine");
    const panel = page.locator("details", { hasText: "Propose a Badge" });
    await panel.locator("summary").click();

    await expect(panel.getByLabel("Associated Course")).toBeVisible();
    await expect(panel.getByLabel("Name", { exact: true })).toBeVisible();
    await expect(panel.getByLabel("Description")).toBeVisible();
    await expect(panel.getByLabel("Criteria")).toBeVisible();
    await expect(panel.getByLabel("Skills, Comma-Separated")).toBeVisible();
    await expect(panel.getByLabel("Alignment Name")).toBeVisible();
    await expect(panel.getByLabel("Alignment URL")).toBeVisible();
    await expect(panel.getByLabel("Expiration Days (Optional)")).toBeVisible();
    await expect(panel.getByLabel(/Badge Artwork/)).toBeVisible();
    await expect(panel.getByLabel("Badge Name")).toHaveCount(0);
    await expect(panel.getByLabel("Grading Period")).toHaveCount(0);
    await expect(panel.getByLabel("Issuing Institution")).toHaveCount(0);
    await expect(panel.getByLabel("Competencies")).toHaveCount(0);
    await expect(panel.getByLabel("Assessment Criteria")).toHaveCount(0);
    await expect(panel.getByLabel("Validity Period (Days)")).toHaveCount(0);
    await page.screenshot({
      path: resolve(evidenceDir, `proposal-form-${project}.png`),
      fullPage: true,
    });

    await chooseCourse(panel, "Associated Course", courseCode);
    await panel.getByLabel("Name", { exact: true }).fill(badgeName);
    await panel.getByLabel("Description").fill("Formatted description for standardization.");
    await panel.getByLabel("Criteria").fill("Formatted criteria preserved through editing.");
    await panel.getByLabel("Skills, Comma-Separated").fill("Alignment, Standardization, Testing");
    await panel.getByLabel("Alignment Name").fill("SOC Badge Standard");
    await panel.getByLabel("Alignment URL").fill("https://example.test/soc-badge-standard");
    await panel.getByLabel("Expiration Days (Optional)").fill("365");
    await panel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await panel.getByRole("button", { name: "Create Proposal" }).click();

    await expect(page.getByRole("heading", { name: badgeName })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("365 days")).toBeVisible();
    await expect(page.getByText("Badge definition created as a draft.")).toBeVisible();

    const editPanel = page.locator("details", { hasText: "Edit Badge" });
    await expect(editPanel).toBeVisible();
    await expect(editPanel.getByLabel("Name", { exact: true })).toHaveValue(badgeName);
    await expect(editPanel.getByLabel("Skills, Comma-Separated")).toHaveValue(
      "Alignment, Standardization, Testing",
    );
    await expect(editPanel.getByLabel("Alignment Name")).toHaveValue("SOC Badge Standard");
    await expect(editPanel.getByLabel("Alignment URL")).toHaveValue(
      "https://example.test/soc-badge-standard",
    );
    await expect(editPanel.getByLabel("Expiration Days (Optional)")).toHaveValue("365");
    await expect(editPanel.getByLabel("Description")).toContainText("Formatted description");
    await expect(editPanel.getByLabel("Criteria")).toContainText("Formatted criteria");
    await expect(editPanel.getByLabel("Grading Period")).toHaveCount(0);
    await expect(editPanel.getByLabel("Issuing Institution")).toHaveCount(0);
    await expect(editPanel.getByLabel("Competencies")).toHaveCount(0);
    await expect(editPanel.getByLabel("Assessment Criteria")).toHaveCount(0);
    await page.screenshot({
      path: resolve(evidenceDir, `edit-proposal-${project}.png`),
      fullPage: true,
    });

    await editPanel.getByLabel("Alignment Name").fill("SOC Badge Standard v2");
    await editPanel.getByLabel("Criteria").fill("Updated criteria remains formatted.");
    await editPanel.getByRole("button", { name: "Save Badge Draft" }).click();
    await expect(page.getByText("Badge draft updated.", { exact: false })).toBeVisible();

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("Badge version submitted for approval.")).toBeVisible();
    await expect(page.getByText("Pending Approval").first()).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `proposal-submitted-${project}.png`),
      fullPage: true,
    });
  });
});
