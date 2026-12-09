import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { Prisma } from "@prisma/client";
import type { Page } from "@playwright/test";

import { chooseCourse } from "./course-combobox-helper";
import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<
  | "E2E_ADMIN_EMAIL"
  | "E2E_ADMIN_PASSWORD"
  | "E2E_STUDENT_EMAIL"
  | "E2E_STUDENT_PASSWORD"
  | "E2E_SIGNED_DESKTOP_PUBLIC_ID"
  | "E2E_SIGNED_DESKTOP_ISSUANCE_ID",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const suffix = `${Date.now()}`.slice(-7);
const courseCode = `HF08-${suffix}`;
const badgeName = `HF08 Lists ${suffix}`;
const artwork = resolve(process.cwd(), "public/images/hausoclogo.png");
const evidenceDir = resolve(process.cwd(), "docs/evidence/hotfixes/HF-08");

const intro =
  "To earn this badge, students must successfully complete a hands-on skills assessment demonstrating their ability to:";
const items = [
  "Install and configure a server operating system.",
  "Create and manage user accounts and groups.",
  "Configure file and directory permissions.",
  "Configure basic network settings and connectivity.",
  "Install, configure, and manage essential server services.",
  "Implement basic server security measures.",
  "Perform system monitoring and basic troubleshooting.",
  "Complete the required tasks independently within the allotted time.",
];

function fixturePath(project: string, name: string) {
  return resolve(evidenceDir, `${name}-${project}.png`);
}

async function loginAdmin(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function loginStudent(page: Page) {
  await page.goto("/student/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_STUDENT_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_STUDENT_PASSWORD);
  await page.getByRole("button", { name: "Sign In to Student Portal" }).click();
  await expect(page).toHaveURL(/\/student$/, { timeout: 20_000 });
}

async function createCourse(page: Page) {
  await page.goto("/catalog");
  const panel = page.locator("details", { hasText: "Create Course" });
  await panel.locator("summary").click();
  await panel.getByLabel("Course Code").fill(courseCode);
  await panel.getByLabel("Course Title").fill(`HF08 List Course ${suffix}`);
  await panel.getByLabel("Description").fill("HF08 list rendering course");
  await panel.getByLabel(/Academic Programs/).fill("BS Computer Science");
  await panel.getByRole("button", { name: "Create Course" }).click();
  await expect(page.getByText("Course created successfully.")).toBeVisible();
}

async function buildCriteriaList(field: ReturnType<Page["locator"]>) {
  const editor = field.getByLabel("Criteria", { exact: true });
  await editor.click();
  await editor.type(intro);
  await editor.press("Enter");
  await editor.type(items[0]!);
  await field.getByRole("button", { name: "Bulleted list" }).click();
  for (const item of items.slice(1, 6)) {
    await editor.press("Enter");
    await editor.type(item);
  }
  await editor.press("Enter");
  await field.getByRole("button", { name: "Nest list item", exact: true }).click();
  await editor.type(items[6]!);
  await editor.press("Enter");
  await field.getByRole("button", { name: "Unnest list item", exact: true }).click();
  await editor.type(items[7]!);
}

test.describe.serial("HF-08 rich-text list formatting", () => {
  test("lists render in the editor, preview, saved badge and reopened editor", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidenceDir, { recursive: true });
    await loginAdmin(page);
    await createCourse(page);

    await page.goto("/library");
    const panel = page.locator("details", { hasText: "Create Badge Definition" });
    await panel.locator("summary").click();
    await chooseCourse(panel, "Associated Course", courseCode);
    await panel.getByLabel("Name", { exact: true }).fill(badgeName);

    const descriptionField = panel.locator(".rich-text-field").nth(0);
    const description = descriptionField.getByLabel("Description", { exact: true });
    await description.fill("Step one");
    await descriptionField.getByRole("button", { name: "Numbered list" }).click();
    await description.press("Enter");
    await description.type("Step two");
    const ordered = descriptionField.locator(".rich-text-content ol").first();
    await expect(ordered).toHaveCSS("list-style-type", "decimal");
    await expect(descriptionField.locator(".rich-text-content li")).toHaveCount(2);

    const criteriaField = panel.locator(".rich-text-field").nth(1);
    await buildCriteriaList(criteriaField);

    const bullet = criteriaField.locator(".rich-text-content > ul").first();
    await expect(bullet).toHaveCSS("list-style-type", "disc");
    await expect(criteriaField.locator(".rich-text-content > p").first()).toContainText(
      "hands-on skills assessment",
    );
    await expect(criteriaField.locator(".rich-text-content li")).toHaveCount(8);
    const nested = criteriaField.locator(".rich-text-content ul ul").first();
    await expect(nested).toHaveCSS("list-style-type", "circle");
    const topBox = await bullet.locator("> li").first().boundingBox();
    const nestedBox = await nested.locator("> li").first().boundingBox();
    expect(nestedBox!.x).toBeGreaterThan(topBox!.x);

    await page.screenshot({
      path: fixturePath(testInfo.project.name, "editor-lists"),
      fullPage: true,
    });

    await descriptionField.getByRole("button", { name: "Preview" }).click();
    await expect(descriptionField.locator(".rich-text-editor-preview ol").first()).toHaveCSS(
      "list-style-type",
      "decimal",
    );
    await descriptionField.getByRole("button", { name: "Preview" }).click();

    await criteriaField.getByRole("button", { name: "Preview" }).click();
    await expect(criteriaField.locator(".rich-text-editor-preview ul").first()).toHaveCSS(
      "list-style-type",
      "disc",
    );
    await expect(criteriaField.locator(".rich-text-editor-preview ul ul").first()).toHaveCSS(
      "list-style-type",
      "circle",
    );
    await page.screenshot({
      path: fixturePath(testInfo.project.name, "preview-lists"),
      fullPage: true,
    });
    await criteriaField.getByRole("button", { name: "Preview" }).click();

    await panel.getByLabel(/Badge Artwork/).setInputFiles(artwork);
    await panel.getByRole("button", { name: "Create Badge" }).click();
    await expect(page.getByRole("heading", { name: badgeName })).toBeVisible();

    const renderedBullet = page.locator(".rich-text-rendered ul").first();
    await expect(renderedBullet).toHaveCSS("list-style-type", "disc");
    await expect(page.locator(".rich-text-rendered ol").first()).toHaveCSS(
      "list-style-type",
      "decimal",
    );
    await expect(page.locator(".rich-text-rendered li")).toHaveCount(10);
    await page.screenshot({
      path: fixturePath(testInfo.project.name, "library-lists"),
      fullPage: true,
    });

    const editPanel = page.locator("details", { hasText: "Edit Badge" });
    await expect(editPanel).toBeVisible();
    const reopened = editPanel.locator(".rich-text-field").nth(1);
    await expect(reopened.locator(".rich-text-content ul").first()).toHaveCSS(
      "list-style-type",
      "disc",
    );
    await expect(reopened.locator(".rich-text-content li")).toHaveCount(8);
    await expect(reopened.locator(".rich-text-content > p").first()).toContainText(
      "hands-on skills assessment",
    );
  });

  test("issued, student and public views render the original list formatting", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidenceDir, { recursive: true });
    const prisma = getE2ePrisma();
    const issuance = await prisma.badgeIssuance.findUniqueOrThrow({
      where: { id: fixture.E2E_SIGNED_DESKTOP_ISSUANCE_ID },
      include: { badgeTemplate: true },
    });
    if (!issuance.badgeTemplate) throw new Error("Signed fixture has no badge template");
    const originalTemplateId = issuance.badgeTemplateId;
    const originalSnapshot = issuance.achievementSnapshotJson;
    const originalSigned = JSON.stringify(issuance.signedCredentialJson ?? null);
    const originalCredential = JSON.stringify(issuance.credentialJson);
    const listHtml = `<p>${intro}</p><ul>${items
      .map((item) => `<li>${item}</li>`)
      .join("")}</ul><ol><li>Step one</li><li>Step two</li></ol>`;
    const template = await prisma.badgeTemplate.create({
      data: {
        classId: issuance.classId,
        ownerUserId: issuance.badgeTemplate.ownerUserId,
        name: `${issuance.badgeTemplate.name} HF08`,
        description: listHtml,
        criteria: listHtml,
        imagePath: issuance.badgeTemplate.imagePath,
        expiresAfterDays: issuance.badgeTemplate.expiresAfterDays,
        metadataJson:
          issuance.badgeTemplate.metadataJson === null
            ? Prisma.JsonNull
            : (issuance.badgeTemplate.metadataJson as Prisma.InputJsonValue),
      },
    });
    try {
      await prisma.badgeIssuance.update({
        where: { id: issuance.id },
        data: {
          badgeTemplateId: template.id,
          achievementSnapshotJson: {
            ...(originalSnapshot as Record<string, unknown>),
            templateUpdatedAt: template.updatedAt.toISOString(),
            description: "flat description",
            criteria: { narrative: "flat criteria" },
          } as Prisma.InputJsonValue,
        },
      });

      await page.goto(`/credentials/${fixture.E2E_SIGNED_DESKTOP_PUBLIC_ID}`);
      await expect(page.locator(".rich-text-rendered ul").first()).toHaveCSS(
        "list-style-type",
        "disc",
      );
      await expect(page.locator(".rich-text-rendered ol").first()).toHaveCSS(
        "list-style-type",
        "decimal",
      );
      await expect(page.locator(".rich-text-rendered li")).toHaveCount(20);
      await page.screenshot({
        path: fixturePath(testInfo.project.name, "public-lists"),
        fullPage: true,
      });

      await loginAdmin(page);
      await page.goto(`/issued/${fixture.E2E_SIGNED_DESKTOP_ISSUANCE_ID}`);
      await expect(page.locator(".rich-text-rendered ul").first()).toHaveCSS(
        "list-style-type",
        "disc",
      );
      await expect(page.locator(".rich-text-rendered li")).toHaveCount(20);

      await loginStudent(page);
      await page.goto(`/student/badges/${fixture.E2E_SIGNED_DESKTOP_ISSUANCE_ID}`);
      await expect(page.locator(".rich-text-rendered ul").first()).toHaveCSS(
        "list-style-type",
        "disc",
      );
      await expect(page.locator(".rich-text-rendered li")).toHaveCount(20);

      const after = await prisma.badgeIssuance.findUniqueOrThrow({
        where: { id: issuance.id },
      });
      expect(JSON.stringify(after.signedCredentialJson ?? null)).toBe(originalSigned);
      expect(JSON.stringify(after.credentialJson)).toBe(originalCredential);
    } finally {
      await prisma.badgeIssuance.update({
        where: { id: issuance.id },
        data: {
          badgeTemplateId: originalTemplateId,
          achievementSnapshotJson: originalSnapshot as Prisma.InputJsonValue,
        },
      });
      await prisma.badgeTemplate.delete({ where: { id: template.id } });
    }
  });
});
