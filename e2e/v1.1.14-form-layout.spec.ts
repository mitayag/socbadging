import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD", string>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const phase = process.env.FORM_LAYOUT_PHASE === "before" ? "before" : "after";
const evidence = resolve(process.cwd(), "docs/evidence/v1.1.14");
const suffix = `${Date.now()}`.slice(-7);
const targetEmail = `v1114-layout-${suffix}@example.test`;
const targetName = `V1114 Layout Faculty ${suffix}`;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function hideDevPortal(page: Page) {
  await page
    .addStyleTag({ content: "nextjs-portal{display:none!important}" })
    .catch(() => undefined);
}

async function openCreateForm(page: Page) {
  await page.goto("/faculty");
  const details = page.locator("details", { hasText: "Create Faculty Account" });
  if (!(await details.getAttribute("open"))) await details.locator("summary").click();
  await expect(details.locator("form.form-grid")).toBeVisible();
  return details;
}

async function createTarget() {
  const prisma = getE2ePrisma();
  await cleanupTarget();
  return prisma.user.create({
    data: {
      name: targetName,
      email: targetEmail,
      normalizedEmail: targetEmail,
      passwordHash: "synthetic-layout-hash",
      role: "FACULTY",
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      firstLoginAt: new Date(),
      facultyProfile: { create: { employeeId: `V1114-${suffix}` } },
    },
  });
}

async function cleanupTarget() {
  const prisma = getE2ePrisma();
  const users = await prisma.user.findMany({
    where: { normalizedEmail: { in: [targetEmail, `v1114-created-${suffix}@example.test`] } },
    select: { id: true },
  });
  if (!users.length) return;
  const ids = users.map((user) => user.id);
  await prisma.facultyNotification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: ids } } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: ids } } });
  await prisma.facultyPermissionGrant.deleteMany({ where: { userId: { in: ids } } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: ids } }, { entityId: { in: ids } }] },
  });
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.facultyProfile.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

function screenshotName(name: string) {
  return `${phase}-${name}.png`;
}

async function metrics(page: Page, selector: string) {
  return page.locator(selector).evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      columns: styles.gridTemplateColumns.split(" ").filter(Boolean).length,
      width: element.getBoundingClientRect().width,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    };
  });
}

const syntheticRoleIds = [1, 2, 3].map((index) => `v1114-role-${suffix}-${index}`);

async function seedSyntheticRole() {
  const prisma = getE2ePrisma();
  await prisma.facultyRole.deleteMany({ where: { id: { in: syntheticRoleIds } } });
  for (const [index, id] of syntheticRoleIds.entries()) {
    await prisma.facultyRole.create({
      data: {
        id,
        slug: `v1114-layout-${suffix}-${index + 1}`,
        name: `Layout Review Template ${index + 1}`,
        description: "Synthetic role used only by the disposable layout suite.",
        isSystem: false,
        isProtected: false,
        permissions: {
          create: [
            { permission: "badge.library.view" },
            { permission: "monitoring.view" },
            { permission: "department.view" },
          ].slice(0, index + 1),
        },
      },
    });
  }
}

async function cleanupSyntheticRole() {
  const prisma = getE2ePrisma();
  await prisma.facultyRolePermission.deleteMany({
    where: { roleId: { in: syntheticRoleIds } },
  });
  await prisma.facultyRoleAssignment.deleteMany({
    where: { roleId: { in: syntheticRoleIds } },
  });
  await prisma.facultyRole.deleteMany({ where: { id: { in: syntheticRoleIds } } });
}

test.describe.serial("v1.1.14 system-wide form layout", () => {
  test.beforeAll(async () => {
    await seedSyntheticRole();
  });

  test.afterAll(async () => {
    await cleanupTarget();
    await cleanupSyntheticRole();
  });

  test("captures Faculty creation layout at desktop, tablet, and mobile widths", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidence, { recursive: true });
    await login(page);
    const details = await openCreateForm(page);
    await hideDevPortal(page);

    for (const viewport of [
      { name: "desktop", width: 1440, height: 1000 },
      { name: "wide", width: 1920, height: 1080 },
      { name: "tablet", width: 1024, height: 900 },
      { name: "mobile", width: 390, height: 844 },
      { name: "narrow", width: 320, height: 760 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect(details).toBeVisible();
      await details.screenshot({
        path: resolve(evidence, screenshotName(`faculty-create-${viewport.name}`)),
      });
      const overflow = await page.evaluate(() => {
        const root = document.documentElement;
        const form = document.querySelector("details form.form-grid");
        return {
          page: root.scrollWidth > root.clientWidth + 1,
          form: form ? form.scrollWidth > form.clientWidth + 1 : false,
        };
      });
      expect(overflow.page, `${viewport.name} page horizontal overflow`).toBe(false);
      if (phase === "after") {
        expect(overflow.form, `${viewport.name} form horizontal overflow`).toBe(false);
      }
      if (viewport.name === "desktop") {
        await details.screenshot({
          path: resolve(evidence, screenshotName("faculty-create-roles-permissions")),
        });
      }
    }
    expect(testInfo.project.name).toBe("desktop");
  });

  test("uses responsive role and permission grids and preserves filtered selections", async ({
    page,
  }) => {
    await login(page);
    const details = await openCreateForm(page);
    const roleGrid = details.locator(".role-template-grid");
    const permissionGroups = details.locator(".permission-groups");

    if (phase === "after") {
      await page.setViewportSize({ width: 1440, height: 1000 });
      expect((await metrics(page, ".role-template-grid")).columns).toBeGreaterThanOrEqual(3);
      expect((await metrics(page, ".permission-groups")).columns).toBeGreaterThanOrEqual(2);

      await page.setViewportSize({ width: 1024, height: 900 });
      expect((await metrics(page, ".role-template-grid")).columns).toBe(2);
      expect((await metrics(page, ".permission-groups")).columns).toBe(2);

      await page.setViewportSize({ width: 390, height: 844 });
      expect((await metrics(page, ".role-template-grid")).columns).toBe(1);
      expect((await metrics(page, ".permission-groups")).columns).toBe(1);
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    const delegationBox = await details.locator(".delegation-fields").boundingBox();
    const formBox = await details.locator("form.form-grid").boundingBox();
    if (phase === "after") {
      expect(delegationBox?.width ?? 0).toBeGreaterThan((formBox?.width ?? 0) * 0.9);
    }

    const selectedPermission = details.getByLabel("Manage departments", { exact: true });
    await selectedPermission.check();
    const search = details.getByLabel("Search permissions");
    await search.fill("backup");
    if (phase === "after") {
      await expect(
        details.locator('input[type="hidden"][name="permissions"][value="department.manage"]'),
      ).toHaveCount(1);
    }
    await search.fill("");
    await expect(selectedPermission).toBeChecked();

    const roleCard = details.locator(".role-template-card input[name='roleIds']").first();
    if ((await roleCard.count()) > 0) {
      await roleCard.check();
      await expect(roleCard).toBeChecked();
    }
    await expect(roleGrid).toBeVisible();
    await expect(permissionGroups).toBeVisible();
    if (phase === "after") {
      await expect(details.getByText("Delegation scope", { exact: true })).toBeVisible();
    }
  });

  test("captures Faculty access management and representative module forms", async ({ page }) => {
    const target = await createTarget();
    await login(page);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/faculty/${target.id}/delegation`);
    await hideDevPortal(page);
    await expect(page.getByRole("heading", { name: target.name })).toBeVisible();
    await page
      .locator("section.panel")
      .last()
      .screenshot({
        path: resolve(evidence, screenshotName("faculty-delegation-desktop")),
      });

    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .locator("section.panel")
      .last()
      .screenshot({
        path: resolve(evidence, screenshotName("faculty-delegation-mobile")),
      });

    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const route of [
      { path: "/students", label: "Student Management" },
      { path: "/classes", label: "Class Management" },
      { path: "/catalog", label: "Course Catalog" },
      { path: "/roles-permissions", label: "Roles and Permissions" },
      { path: "/backups", label: "Backup and Restore" },
    ]) {
      await page.goto(route.path);
      await hideDevPortal(page);
      await expect(page.locator("main")).toBeVisible();
      if (route.path === "/roles-permissions") {
        const createRole = page.locator("details", { hasText: "Create Custom Role" });
        if (!(await createRole.getAttribute("open"))) {
          await createRole.locator("summary").click();
        }
      }
      await page.locator("main").screenshot({
        path: resolve(
          evidence,
          screenshotName(`${route.path.replaceAll("/", "-").replace(/^-/, "") || "dashboard"}`),
        ),
      });
    }
  });

  test("creates a synthetic Faculty account through the corrected form", async ({ page }) => {
    test.skip(phase === "before", "Submission validation runs after the layout correction.");
    const createdEmail = `v1114-created-${suffix}@example.test`;
    await login(page);
    const details = await openCreateForm(page);
    const form = details.locator("form.form-grid");
    await form.getByLabel("Full Name").fill(`V1114 Created ${suffix}`);
    await form.getByLabel("Email").fill(createdEmail);
    await form.getByLabel("Employee ID").fill(`V1114-CREATED-${suffix}`);
    await form.getByRole("button", { name: "Create Faculty" }).click();
    await expect(page).toHaveURL(/\/faculty\?q=/);
    await expect(page.getByText("Faculty account created successfully.")).toBeVisible();
    const user = await getE2ePrisma().user.findUnique({
      where: { normalizedEmail: createdEmail },
      select: { id: true, mustChangePassword: true, role: true },
    });
    expect(user).toMatchObject({ role: "FACULTY", mustChangePassword: true });
  });
});
