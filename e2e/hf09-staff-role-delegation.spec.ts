import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import argon2 from "argon2";
import type { Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD", string>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const suffix = `${Date.now()}`.slice(-7);
const roleName = `Course Catalog Encoder ${suffix}`;
const roleSlug = `course-catalog-encoder-${suffix}`;
const staffEmail = `hf09-staff-${suffix}@example.test`;
const staffPassword = `Hf09-Staff-${suffix}-Password`;
const createdCourseCode = `HF09-${suffix}`;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

function evidencePath(name: string, project: string) {
  const dir = resolve(process.cwd(), "docs/evidence/hotfixes/HF-09");
  mkdirSync(dir, { recursive: true });
  return resolve(dir, `${name}-${project}.png`);
}

async function screenshot(page: Page, name: string, project: string) {
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: evidencePath(name, project), fullPage: true });
}

test.describe.serial("HF-09 Staff accounts and role delegation", () => {
  test.afterAll(async () => {
    const prisma = getE2ePrisma();
    const users = await prisma.user.findMany({
      where: { normalizedEmail: staffEmail },
      select: { id: true },
    });
    const ids = users.map((user) => user.id);
    if (ids.length) {
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.facultyNotification.deleteMany({ where: { userId: { in: ids } } });
      await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: ids } } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await prisma.staffProfile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    const role = await prisma.facultyRole.findUnique({ where: { slug: roleSlug } });
    if (role) {
      await prisma.facultyRolePermission.deleteMany({ where: { roleId: role.id } });
      await prisma.facultyRole.delete({ where: { id: role.id } });
    }
    await prisma.course.deleteMany({ where: { normalizedCode: createdCourseCode } });
  });

  test("administrator creates a course catalog role and a staff account", async ({
    page,
  }, testInfo) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);

    await page.goto("/roles-permissions");
    await expect(page.getByRole("heading", { name: "Roles & Permissions" })).toBeVisible();
    const createRole = page.locator("details", { hasText: "Create Custom Role" });
    await createRole.locator("summary").click();
    await createRole.getByLabel("Role Name").fill(roleName);
    await createRole.getByLabel("Slug (optional)").fill(roleSlug);
    await createRole.getByLabel("View course catalog").check();
    await createRole.getByLabel("Add courses").check();
    await createRole.getByLabel("Edit courses").check();
    await createRole.getByRole("button", { name: "Create Role" }).click();
    await expect(page.getByText("Role created successfully.")).toBeVisible();
    await screenshot(page, "course-catalog-permission-group", testInfo.project.name);

    await page.goto("/staff");
    await expect(page.getByRole("heading", { name: "Staff Management" })).toBeVisible();
    const createStaff = page.locator("details", { hasText: "Add Staff Account" });
    await createStaff.locator("summary").click();
    await createStaff.getByLabel("First Name").fill("Hazel");
    await createStaff.getByLabel("Last Name").fill("Encoder");
    await createStaff.getByLabel("Institutional Email").fill(staffEmail);
    await createStaff.getByLabel("Designation").fill("Department Secretary");
    await createStaff.getByLabel(roleName).check();
    await createStaff.locator('select[name="scope"]').selectOption("SCHOOL");
    await screenshot(page, "add-staff-account", testInfo.project.name);
    await createStaff.getByRole("button", { name: "Create Staff Account" }).click();
    await expect(page.getByText(/Staff account created/)).toBeVisible();

    await page.goto(`/staff?q=${encodeURIComponent(staffEmail)}`);
    const row = page.getByRole("row", { name: new RegExp(staffEmail) });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Hazel Encoder");
    await expect(row).toContainText(roleName);
    await expect(row).toContainText("Active");
    await screenshot(page, "staff-management", testInfo.project.name);

    const prisma = getE2ePrisma();
    await prisma.user.update({
      where: { normalizedEmail: staffEmail },
      data: {
        passwordHash: await argon2.hash(staffPassword),
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
        loginStatus: "PREVIOUSLY_LOGGED_IN",
      },
    });
  });

  test("staff sees only authorized navigation and can manage courses", async ({
    page,
  }, testInfo) => {
    await login(page, staffEmail, staffPassword);
    await expect(page.getByText("Staff Overview")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Welcome back, Hazel/ })).toBeVisible();
    if (testInfo.project.name === "desktop") {
      await expect(
        page.locator("nav.primary-nav").getByRole("link", { name: "Course Catalog" }),
      ).toBeVisible();
    } else {
      await expect(
        page.locator("a.stat-card", { hasText: "Course Catalog" }).first(),
      ).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Classes", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Faculty Management" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Roles & Permissions" })).toHaveCount(0);
    await screenshot(page, "permission-based-staff-navigation", testInfo.project.name);

    await page.goto("/catalog");
    await expect(page.getByRole("heading", { name: "Course Catalog" })).toBeVisible();
    const createCourse = page.locator("details", { hasText: "Create Course" });
    await createCourse.locator("summary").click();
    await createCourse.getByLabel("Course Code").fill(createdCourseCode);
    await createCourse.getByLabel("Course Title").fill("HF-09 Staff Encoded Course");
    await createCourse.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("Course created successfully.")).toBeVisible();
    await screenshot(page, "staff-course-catalog-access", testInfo.project.name);

    await page.goto("/classes");
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/faculty");
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/staff");
    await expect(page).toHaveURL(/\/dashboard$/);
    await screenshot(page, "unauthorized-access-denial", testInfo.project.name);
  });

  test("removing the staff role revokes catalog access immediately", async ({ page }, testInfo) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto(`/staff?q=${encodeURIComponent(staffEmail)}`);
    const row = page.getByRole("row", { name: new RegExp(staffEmail) });
    await expect(row).toBeVisible();
    await row.locator("details", { hasText: "Roles" }).locator("summary").click();
    await row.getByLabel(roleName).uncheck();
    await row.getByRole("button", { name: "Save Roles" }).click();
    await expect(page.getByText("Staff role assignments updated.")).toBeVisible();
    await screenshot(page, "staff-roles-removed", testInfo.project.name);

    await page.context().clearCookies();
    await login(page, staffEmail, staffPassword);
    await expect(
      page.getByText("No administrative responsibilities have been assigned"),
    ).toBeVisible();
    await page.goto("/catalog");
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
