import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { hash } from "argon2";
import type { Page } from "@playwright/test";

import { decryptSensitiveFacultyResetPayload } from "../src/modules/notifications/services/sensitive-payload";
import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD", string>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const evidence = resolve(process.cwd(), "docs/evidence/v1.1.13");
const suffix = `${Date.now()}`.slice(-7);
const permanentPassword = "PermanentPass!2026";
const replacementPassword = "ReplacementPass!2026";

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
}

async function createTarget(label: string) {
  const prisma = getE2ePrisma();
  const email = `v1113-${label}-${suffix}@example.test`;
  const name = `V1113 ${label} Faculty ${suffix}`;
  await prisma.user.deleteMany({ where: { normalizedEmail: email } });
  const user = await prisma.user.create({
    data: {
      name,
      email,
      normalizedEmail: email,
      passwordHash: await hash(permanentPassword),
      role: "FACULTY",
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      firstLoginAt: new Date(),
      lastLoginAt: new Date(),
      facultyProfile: { create: { employeeId: `V1113-${label}-${suffix}` } },
    },
  });
  await prisma.session.create({
    data: {
      sessionToken: `v1113-session-${label}-${suffix}`,
      userId: user.id,
      expires: new Date(Date.now() + 60_000),
    },
  });
  return user;
}

async function cleanup(email: string) {
  const prisma = getE2ePrisma();
  const user = await prisma.user.findUnique({
    where: { normalizedEmail: email },
    select: { id: true },
  });
  if (!user) return;
  await prisma.facultyNotification.deleteMany({ where: { userId: user.id } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: user.id } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: user.id } });
  await prisma.facultyPermissionGrant.deleteMany({ where: { userId: user.id } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: user.id }, { entityId: user.id }] },
  });
  await prisma.session.deleteMany({ where: { userId: user.id } });
  await prisma.facultyProfile.deleteMany({ where: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
}

async function resetThroughDialog(page: Page, name: string, email: string, screenshot?: string) {
  await page.goto("/faculty");
  await page.getByLabel("Search faculty").fill(name);
  await page.getByRole("button", { name: "Apply" }).click();
  const row = page.getByRole("row", {
    name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  });
  await expect(row).toBeVisible();
  await row.getByTitle("Reset access").click();
  const dialog = page.getByRole("dialog", { name: `Reset access for ${name}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("New Temporary Password")).toHaveCount(0);
  await expect(dialog.locator('input[name="temporaryPassword"]')).toHaveCount(0);
  await expect(dialog).toContainText(name);
  await expect(dialog).toContainText(email);
  await expect(dialog).toContainText(
    "The system will generate a secure temporary password and send it to the faculty member's registered institutional email address. Existing sessions will be terminated, and the faculty member must replace the temporary password before accessing the system.",
  );
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Reset Access and Send Email" });
  await expect(confirm).toBeVisible();
  if (screenshot) {
    await dialog.screenshot({ path: resolve(evidence, screenshot) });
  }
  await confirm.click();
  await expect(
    page.getByText(/Faculty access was reset\. A secure temporary password/),
  ).toBeVisible();
}

test.describe.serial("v1.1.13 automated faculty password reset", () => {
  test.afterAll(async () => {
    await cleanup(`v1113-temp-${suffix}@example.test`);
    await cleanup(`v1113-link-${suffix}@example.test`);
  });

  test("Administrator reset generates credentials, revokes sessions, and forces replacement", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidence, { recursive: true });
    const target = await createTarget("temp");
    const prisma = getE2ePrisma();

    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);
    await resetThroughDialog(
      page,
      target.name,
      target.email,
      `faculty-reset-dialog-${testInfo.project.name}.png`,
    );

    const user = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(user.mustChangePassword).toBe(true);
    expect(user.temporaryPasswordExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(user.passwordResetGeneration).toBe(1);
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    const notification = await prisma.facultyNotification.findFirstOrThrow({
      where: { userId: target.id, type: "PASSWORD_RESET" },
      orderBy: { createdAt: "desc" },
    });
    expect(notification.status).toBe("PENDING");
    expect(JSON.stringify(notification)).not.toContain("temporaryPassword");
    const payload = decryptSensitiveFacultyResetPayload(notification.payloadEncrypted!);

    await page.context().clearCookies();
    await login(page, target.email, payload.temporaryPassword);
    await expect(page).toHaveURL(/\/change-password$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/change-password$/);
    await page.goto("/faculty-support");
    await expect(page).toHaveURL(/\/change-password$/);
    const apiResponse = await page.request.get("/api/issued/export");
    expect(apiResponse.status()).toBe(403);

    await page.getByLabel("Current Temporary Password").fill(payload.temporaryPassword);
    await page.getByLabel("New Password", { exact: true }).fill(replacementPassword);
    await page.getByLabel("Confirm New Password").fill(replacementPassword);
    await page.getByRole("button", { name: "Update Password" }).click();
    await expect(page).toHaveURL(/\/login\?notice=password-updated$/);

    await login(page, target.email, replacementPassword);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Account Settings" })).toBeVisible();
  });

  test("the emailed replacement link establishes a permanent password and consumes the token", async ({
    page,
  }) => {
    const target = await createTarget("link");
    const prisma = getE2ePrisma();

    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);
    await resetThroughDialog(page, target.name, target.email);

    const notification = await prisma.facultyNotification.findFirstOrThrow({
      where: { userId: target.id, type: "PASSWORD_RESET" },
      orderBy: { createdAt: "desc" },
    });
    const payload = decryptSensitiveFacultyResetPayload(notification.payloadEncrypted!);
    await page.context().clearCookies();

    await page.goto(`/recover/${payload.resetToken}`);
    await expect(page.getByRole("heading", { name: "Reset Staff Password" })).toBeVisible();
    await page.getByLabel("New Password", { exact: true }).fill("LinkedPass!2026");
    await page.getByLabel("Confirm New Password").fill("LinkedPass!2026");
    await page.getByRole("button", { name: "Reset Password" }).click();
    await expect(page).toHaveURL(/\/login\?notice=staff-password-reset$/);

    const replaced = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(replaced.mustChangePassword).toBe(false);
    expect(replaced.temporaryPasswordExpiresAt).toBeNull();
    expect(
      await prisma.passwordResetToken.count({ where: { userId: target.id, usedAt: null } }),
    ).toBe(0);

    await page.goto(`/recover/${payload.resetToken}`);
    await expect(
      page.getByText("This recovery link is invalid, expired, or already used."),
    ).toBeVisible();

    await login(page, target.email, "LinkedPass!2026");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("Faculty Support dialog uses the same automatic reset confirmation", async ({ page }) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/faculty-support");
    const row = page
      .getByRole("row")
      .filter({ has: page.getByTitle("Reset faculty password") })
      .first();
    await row.getByTitle("Reset faculty password").click();
    const dialog = page.getByRole("dialog", { name: /Reset password for/ });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("New Temporary Password")).toHaveCount(0);
    await expect(dialog.locator('input[name="temporaryPassword"]')).toHaveCount(0);
    await expect(dialog).toContainText(
      "The system will generate a secure temporary password and send it to the faculty member's registered institutional email address.",
    );
    await expect(dialog.getByRole("button", { name: "Reset Access and Send Email" })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });
});
