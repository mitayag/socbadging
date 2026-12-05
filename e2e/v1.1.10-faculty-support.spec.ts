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
const targetEmail = `v1110-support-target-${suffix}@example.test`;
const targetName = `V1110 Support Target ${suffix}`;
const evidenceDirectory = resolve(process.cwd(), "docs/evidence/v1.1.10");

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function openNavigationIfNeeded(page: Page, mobile: boolean) {
  if (!mobile) return;
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Navigation menu" })).toBeVisible();
}

async function createSyntheticTarget() {
  const prisma = getE2ePrisma();
  await prisma.user.deleteMany({ where: { normalizedEmail: targetEmail } });
  return prisma.user.create({
    data: {
      name: targetName,
      email: targetEmail,
      normalizedEmail: targetEmail,
      passwordHash: "e2e-no-login",
      role: "FACULTY",
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      firstLoginAt: new Date(),
      lastLoginAt: new Date(),
      facultyProfile: { create: { employeeId: `V1110-${suffix}` } },
    },
  });
}

async function grantSupportPermission() {
  const prisma = getE2ePrisma();
  const user = await prisma.user.findUniqueOrThrow({
    where: { normalizedEmail: fixture.E2E_FACULTY_EMAIL.toLowerCase() },
    select: { id: true },
  });
  await prisma.facultyPermissionGrant.deleteMany({
    where: { userId: user.id, permission: "faculty.password.reset" },
  });
  await prisma.facultyPermissionGrant.create({
    data: { userId: user.id, permission: "faculty.password.reset", scope: "SCHOOL" },
  });
  return user.id;
}

test.describe.serial("v1.1.10 Faculty Support correction", () => {
  test.afterAll(async () => {
    const prisma = getE2ePrisma();
    const user = await prisma.user.findUnique({
      where: { normalizedEmail: fixture.E2E_FACULTY_EMAIL.toLowerCase() },
      select: { id: true },
    });
    if (user) {
      await prisma.facultyPermissionGrant.deleteMany({
        where: { userId: user.id, permission: "faculty.password.reset" },
      });
    }
    await prisma.user.deleteMany({ where: { normalizedEmail: targetEmail } });
  });

  test("ordinary faculty does not see support navigation and cannot open it directly", async ({
    page,
  }, testInfo) => {
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await openNavigationIfNeeded(page, testInfo.project.name === "mobile");
    await expect(page.getByRole("link", { name: "Faculty Support" })).toHaveCount(0);
    const response = await page.goto("/faculty-support");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Faculty Support" })).toHaveCount(0);
  });

  test("administrator can open Faculty Support from the sidebar", async ({ page }, testInfo) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await openNavigationIfNeeded(page, testInfo.project.name === "mobile");
    await page.getByRole("link", { name: "Faculty Support" }).click();
    await expect(page.getByRole("heading", { name: "Faculty Support" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Faculty support accounts table" }),
    ).toBeVisible();
  });

  test("delegated faculty sees support navigation and scoped searchable accounts", async ({
    page,
  }, testInfo) => {
    await grantSupportPermission();
    await createSyntheticTarget();
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await openNavigationIfNeeded(page, testInfo.project.name === "mobile");
    await page.getByRole("link", { name: "Faculty Support" }).click();
    await expect(page.getByRole("heading", { name: "Faculty Support" })).toBeVisible();

    await page.getByLabel("Search faculty").fill(targetName);
    await page.getByRole("button", { name: "Apply" }).click();
    const table = page.getByRole("region", { name: "Faculty support accounts table" });
    await expect(table).toContainText(targetName);
    await expect(table).toContainText(targetEmail);
    await expect(page.getByRole("columnheader", { name: "Account Status" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Assigned Roles" })).toBeVisible();

    await page.getByLabel(`View account details for ${targetName}`).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(targetEmail);
    await expect(dialog).toContainText("Last successful login");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();

    await page.getByLabel("Account status").selectOption("SUSPENDED");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByRole("region", { name: "Faculty support accounts table" })).toHaveCount(
      0,
    );
    await expect(
      page.getByText("No faculty accounts are within your delegated support scope."),
    ).toBeVisible();

    await page.goto("/faculty-support");
    mkdirSync(evidenceDirectory, { recursive: true });
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: resolve(evidenceDirectory, `faculty-support-${testInfo.project.name}.png`),
      fullPage: true,
    });
  });
});
