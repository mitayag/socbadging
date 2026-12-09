import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { chooseCourse } from "./course-combobox-helper";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD", string>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const suffix = `${Date.now()}`.slice(-7);
const courseCode = `HF07-${suffix}`;
const courseTitle = `HF07 WYSIWYG ${suffix}`;
const badgeName = `HF07 Editor ${suffix}`;
const artwork = resolve(process.cwd(), "public/images/hausoclogo.png");
const evidenceDir = resolve(process.cwd(), "docs/evidence/hotfixes/HF-07");

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function createCourse(page: Page) {
  await page.goto("/catalog");
  const panel = page.locator("details", { hasText: "Create Course" });
  await panel.locator("summary").click();
  await panel.getByLabel("Course Code").fill(courseCode);
  await panel.getByLabel("Course Title").fill(courseTitle);
  await panel.getByLabel("Description").fill("HF07 WYSIWYG course");
  await panel.getByLabel(/Academic Programs/).fill("BS Computer Science");
  await panel.getByRole("button", { name: "Create Course" }).click();
  await expect(page.getByText("Course created successfully.")).toBeVisible();
}

async function applyTextFormatting(field: ReturnType<Page["locator"]>, size: string) {
  const editor = field.getByLabel("Description", { exact: true });
  await editor.press("ControlOrMeta+A");
  await field.getByRole("button", { name: "Bold" }).click();
  await field.getByLabel("Font family").selectOption("Georgia");
  await field.getByLabel("Font size").selectOption(size);
  await field.getByRole("button", { name: "Text color" }).click();
  await field.getByRole("button", { name: "Text color #b42318" }).click();
}

test.describe.serial("HF-07 WYSIWYG editor", () => {
  test("applies font size and color immediately, persists after save and survives approval", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidenceDir, { recursive: true });
    await login(page);
    await createCourse(page);

    await page.goto("/library");
    const panel = page.locator("details", { hasText: "Create Badge Definition" });
    await panel.locator("summary").click();
    await chooseCourse(panel, "Associated Course", courseCode);
    await panel.getByLabel("Name", { exact: true }).fill(badgeName);

    const descriptionField = panel.locator(".rich-text-field").nth(0);
    const description = descriptionField.getByLabel("Description", { exact: true });
    await description.fill("Size and color sample");
    await applyTextFormatting(descriptionField, "24px");

    const descriptionSpan = descriptionField.locator(".rich-text-content span").first();
    await expect(descriptionSpan).toHaveCSS("font-size", "24px");
    await expect(descriptionSpan).toHaveCSS("color", "rgb(180, 35, 24)");
    await expect(descriptionSpan).toHaveCSS("font-family", /Georgia/);

    await description.press("ControlOrMeta+A");
    await expect(descriptionField.getByLabel("Font size")).toHaveValue("24px");
    await expect(descriptionField.getByLabel("Font family")).toHaveValue("Georgia");

    const descriptionHtml = await descriptionField
      .locator('input[name="description"]')
      .inputValue();
    expect(descriptionHtml).toContain("font-size: 24px");
    expect(descriptionHtml).toMatch(/color: (?:#b42318|rgb\(180, 35, 24\))/);

    const criteriaField = panel.locator(".rich-text-field").nth(1);
    const criteria = criteriaField.getByLabel("Criteria", { exact: true });
    await criteria.fill("First criterion");
    await criteria.press("Enter");
    await criteria.type("Second criterion");
    await criteria.press("ControlOrMeta+A");
    await criteriaField.getByRole("button", { name: "Bulleted list" }).click();
    await criteria.press("ControlOrMeta+A");
    await criteriaField.getByRole("button", { name: "Highlight color" }).click();
    await criteriaField.getByRole("button", { name: "Highlight color #bbf7d0" }).click();
    await expect(criteriaField.locator(".rich-text-content mark").first()).toHaveCSS(
      "background-color",
      "rgb(187, 247, 208)",
    );

    await panel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await panel.getByRole("button", { name: "Create Badge" }).click();
    await expect(page.getByRole("heading", { name: badgeName })).toBeVisible();

    const renderedSpan = page
      .locator(".rich-text-rendered span", { hasText: "Size and color" })
      .first();
    await expect(renderedSpan).toHaveCSS("font-size", "24px");
    await expect(renderedSpan).toHaveCSS("color", "rgb(180, 35, 24)");

    const editPanel = page.locator("details", { hasText: "Edit Badge" });
    await expect(editPanel).toBeVisible();
    const reopened = editPanel.locator(".rich-text-field").nth(0);
    await expect(reopened.locator(".rich-text-content")).toContainText("Size and color");
    await expect(reopened.locator(".rich-text-content span").first()).toHaveCSS(
      "font-size",
      "24px",
    );
    await expect(reopened.locator(".rich-text-content span").first()).toHaveCSS(
      "color",
      "rgb(180, 35, 24)",
    );

    const editCriteriaField = editPanel.locator(".rich-text-field").nth(1);
    const editCriteria = editCriteriaField.getByLabel("Criteria", { exact: true });
    await editCriteria.press("ControlOrMeta+A");
    await editCriteriaField.getByLabel("Font size").selectOption("18px");
    await editCriteriaField.getByRole("button", { name: "Text color" }).click();
    await editCriteriaField.getByRole("button", { name: "Text color #0f766e" }).click();
    await editPanel.getByRole("button", { name: "Save Badge Draft" }).click();
    await expect(page.getByText("Badge draft updated.", { exact: false })).toBeVisible();

    const resaved = page
      .locator("details", { hasText: "Edit Badge" })
      .locator(".rich-text-field")
      .nth(1);
    await expect(resaved.locator(".rich-text-content span").first()).toHaveCSS("font-size", "18px");
    await expect(resaved.locator(".rich-text-content span").first()).toHaveCSS(
      "color",
      "rgb(15, 118, 110)",
    );

    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.screenshot({
      path: resolve(evidenceDir, `editor-${testInfo.project.name}.png`),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("Badge version submitted for approval.")).toBeVisible();
    await page.getByRole("button", { name: "Approve & Publish" }).click();
    await expect(page.getByText("Approval decision recorded.")).toBeVisible();

    const approvedSpan = page
      .locator(".rich-text-rendered span", { hasText: "Size and color" })
      .first();
    await expect(approvedSpan).toHaveCSS("font-size", "24px");
    await expect(approvedSpan).toHaveCSS("color", "rgb(180, 35, 24)");
    await page.screenshot({
      path: resolve(evidenceDir, `approved-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });

  test("toolbar supports formatting, preview, tables and clear formatting without horizontal overflow", async ({
    page,
  }, testInfo) => {
    await login(page);
    await page.goto("/library");
    const panel = page.locator("details", { hasText: "Create Badge Definition" });
    await panel.locator("summary").click();

    const field = panel.locator(".rich-text-field").nth(0);
    const editor = field.getByLabel("Description", { exact: true });
    await editor.fill("Toolbar coverage");
    await editor.press("ControlOrMeta+A");
    for (const name of ["Bold", "Italic", "Underline", "Strikethrough"]) {
      await field.getByRole("button", { name }).click();
    }
    await field.getByRole("button", { name: "Heading 2" }).click();
    await field.getByRole("button", { name: "Align center" }).click();
    await field.getByRole("button", { name: "Clear formatting" }).click();
    await expect(field.locator(".rich-text-content strong")).toHaveCount(0);
    await expect(field.locator(".rich-text-content h2")).toHaveCount(0);

    await editor.click();
    await field.getByRole("button", { name: "Insert table" }).click();
    await expect(field.locator(".rich-text-content table")).toBeVisible();
    await field.getByRole("button", { name: "Add row" }).click();
    await field.getByRole("button", { name: "Add column" }).click();
    await field.getByRole("button", { name: "Delete table" }).click();
    await expect(field.locator(".rich-text-content table")).toHaveCount(0);

    await field.getByRole("button", { name: "Preview" }).click();
    await expect(field.locator(".rich-text-editor-preview")).toBeVisible();
    await field.getByRole("button", { name: "Preview" }).click();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);
    await page.screenshot({
      path: resolve(evidenceDir, `toolbar-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });
});
