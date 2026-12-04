import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<
  "E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD" | "E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const suffix = `${Date.now()}`.slice(-7);
const roleName = `Stage 8 Reviewer ${suffix}`;
const suiteStartedAt = new Date();

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.serial("Stage 8 roles and permissions", () => {
  test("administrator creates a delegated role and assigns it to faculty", async ({
    page,
  }, testInfo) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/roles-permissions");
    await expect(page.getByRole("heading", { name: "Roles & Permissions" })).toBeVisible();

    const createPanel = page.locator("details", { hasText: "Create Custom Role" });
    await createPanel.locator("summary").click();
    await createPanel.getByLabel("Role Name").fill(roleName);
    await createPanel.getByLabel("Slug (optional)").fill(`stage8-reviewer-${suffix}`);
    await createPanel.getByLabel("Review badge proposals").check();
    await createPanel.getByRole("button", { name: "Create Role" }).click();
    await expect(page.getByText("Role created successfully.")).toBeVisible();

    const assignPanel = page.locator("details", { hasText: "Assign Delegated Role" });
    await assignPanel.locator("summary").click();
    const facultySelect = assignPanel.locator('select[name="userId"]');
    const facultyOption = facultySelect
      .locator("option")
      .filter({ hasText: fixture.E2E_FACULTY_EMAIL });
    const facultyValue = await facultyOption.getAttribute("value");
    const facultyLabel = (await facultyOption.textContent())?.trim();
    if (!facultyLabel || !facultyValue) throw new Error("Faculty option not found");
    await facultySelect.selectOption({ label: facultyLabel });
    await assignPanel.locator('select[name="roleId"]').selectOption({ label: roleName });
    await assignPanel.locator('select[name="scope"]').selectOption("SCHOOL");
    await assignPanel.getByRole("button", { name: "Assign Role" }).click();
    await expect(page.getByText("Role assigned successfully.")).toBeVisible();
    await expect(
      page.getByRole("row", { name: new RegExp(`${fixture.E2E_FACULTY_EMAIL}.*${roleName}`) }),
    ).toBeVisible();

    const evidenceDir = resolve(process.cwd(), "docs/evidence/stage-8/8c");
    mkdirSync(evidenceDir, { recursive: true });
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: resolve(evidenceDir, `roles-permissions-${testInfo.project.name}.png`),
      fullPage: true,
    });
    await page.goto(`/faculty/${encodeURIComponent(facultyValue)}/delegation`);
    await expect(page.getByRole("heading", { name: "E2E Faculty" })).toBeVisible();
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.screenshot({
      path: resolve(evidenceDir, `faculty-delegation-${testInfo.project.name}.png`),
      fullPage: true,
    });
    await page.goto("/faculty-support");
    await expect(page.getByRole("heading", { name: "Faculty Support" })).toBeVisible();
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.screenshot({
      path: resolve(evidenceDir, `faculty-support-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });

  test("delegated faculty receives the review queue but not role administration", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
      await page.goto("/library?scope=queue");
      await expect(page.getByRole("heading", { name: "Badge Approval Queue" })).toBeVisible();
      await page.goto("/roles-permissions");
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("heading", { name: "Roles & Permissions" })).toHaveCount(0);
      await page.goto("/faculty-support");
      await expect(page.getByRole("heading", { name: "Faculty Support" })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("administrator assigns a delegated role while creating a faculty account", async ({
    page,
  }) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/faculty");
    const createPanel = page.locator("details", { hasText: "Create Faculty Account" });
    await createPanel.locator("summary").click();
    await createPanel.getByLabel("Full Name").fill(`Stage 8 Created Faculty ${suffix}`);
    await createPanel.getByLabel("Email").fill(`stage8-created-${suffix}@example.test`);
    await createPanel.getByLabel("Employee ID").fill(`S8C1-EMP-${suffix}`);
    await createPanel.getByLabel("Temporary Password").fill("TemporaryPass!2026");
    await createPanel.getByLabel(new RegExp(roleName)).check();
    await createPanel.getByLabel("Delegation Scope").selectOption("SCHOOL");
    await createPanel.getByRole("button", { name: "Create Faculty" }).click();
    await expect(page.getByText("Faculty account created successfully.")).toBeVisible();
    const row = page.getByRole("row", {
      name: new RegExp(`stage8-created-${suffix}@example.test`),
    });
    await expect(row).toBeVisible();
    await row
      .getByLabel(new RegExp(`Manage Roles & Permissions for Stage 8 Created Faculty ${suffix}`))
      .click();
    await expect(
      page.getByRole("heading", { name: `Stage 8 Created Faculty ${suffix}` }),
    ).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(roleName) })).toBeVisible();
    await page.getByLabel("View departments").check();
    await page.getByRole("button", { name: "Save Delegation" }).click();
    await expect(page.getByText("Delegation updated successfully.")).toBeVisible();
  });

  test.afterAll(async () => {
    const prisma = getE2ePrisma();
    await prisma.auditLog.deleteMany({ where: { createdAt: { gte: suiteStartedAt } } });
    const role = await prisma.facultyRole.findUnique({
      where: { slug: `stage8-reviewer-${suffix}` },
      select: { id: true },
    });
    const createdFaculty = await prisma.user.findUnique({
      where: { normalizedEmail: `stage8-created-${suffix}@example.test` },
      select: { id: true },
    });
    const userIds = [createdFaculty?.id].filter((value): value is string => Boolean(value));
    if (role) {
      await prisma.facultyRoleAssignment.deleteMany({ where: { roleId: role.id } });
      await prisma.facultyRolePermission.deleteMany({ where: { roleId: role.id } });
      await prisma.facultyRole.deleteMany({ where: { id: role.id } });
    }
    if (userIds.length) {
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: userIds } }] },
      });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });
});
