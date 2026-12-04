import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { hash } from "argon2";
import type { BrowserContext, Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Record<
  "E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD" | "E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD",
  string
>;
const prisma = getE2ePrisma();
const evidenceDir = resolve(process.cwd(), "docs/evidence/stage-8j/final-uat");
const taskEvidenceDir = resolve(process.cwd(), "docs/evidence/stage-8j/task-01");
const task02EvidenceDir = resolve(process.cwd(), "docs/evidence/stage-8j/task-02");
const task03EvidenceDir = resolve(process.cwd(), "docs/evidence/stage-8j/task-03");

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function createFacultyFixture() {
  const suffix = randomUUID().slice(0, 8);
  const prefix = `s8-final-uat-${suffix}`;
  const password = `Final-UAT-${randomUUID()}`;
  const passwordHash = await hash(password, { type: 2 });
  const departmentId = `${prefix}-department`;
  const chairpersonId = `${prefix}-chairperson`;
  const coordinatorId = `${prefix}-coordinator`;
  const targetId = `${prefix}-target`;
  const outsiderId = `${prefix}-outsider`;
  const chairRoleId = `${prefix}-chair-role`;
  const programRoleId = `${prefix}-program-role`;
  const lifecycleRoleId = `${prefix}-lifecycle-role`;
  const accountIds = [chairpersonId, coordinatorId, targetId, outsiderId];

  await prisma.department.create({
    data: {
      id: departmentId,
      name: `Final UAT Department ${suffix}`,
      normalizedName: `final uat department ${suffix}`,
    },
  });
  for (const [id, label] of [
    [chairpersonId, "Chairperson"],
    [coordinatorId, "Program Coordinator"],
    [targetId, "Target Faculty"],
    [outsiderId, "Outsider Faculty"],
  ] as const) {
    const email = `${id}@example.test`;
    await prisma.user.create({
      data: {
        id,
        name: `Final UAT ${label} ${suffix}`,
        email,
        normalizedEmail: email,
        passwordHash,
        role: "FACULTY",
        status: "ACTIVE",
        loginStatus: "PREVIOUSLY_LOGGED_IN",
        facultyProfile: {
          create: { departmentId, employeeId: `${id}-employee` },
        },
      },
    });
  }
  await prisma.facultyRole.create({
    data: {
      id: chairRoleId,
      slug: "department-chair",
      name: "Department Chairperson",
      isSystem: true,
      permissions: {
        create: [
          { permission: "badge.proposal.review" },
          { permission: "monitoring.view" },
          { permission: "monitoring.export" },
        ],
      },
    },
  });
  await prisma.facultyRole.create({
    data: {
      id: programRoleId,
      slug: "program-coordinator",
      name: "Program Coordinator",
      isSystem: true,
      permissions: {
        create: [{ permission: "badge.proposal.review" }, { permission: "monitoring.view" }],
      },
    },
  });
  await prisma.facultyRole.create({
    data: {
      id: lifecycleRoleId,
      slug: `final-uat-lifecycle-${suffix}`,
      name: "Final UAT Account Lifecycle",
      permissions: {
        create: [
          { permission: "faculty.suspend" },
          { permission: "faculty.reactivate" },
          { permission: "faculty.suspension.view" },
        ],
      },
    },
  });
  await prisma.facultyRoleAssignment.createMany({
    data: [
      { userId: chairpersonId, roleId: chairRoleId, scope: "DEPARTMENT", departmentId },
      { userId: chairpersonId, roleId: lifecycleRoleId, scope: "DEPARTMENT", departmentId },
      { userId: coordinatorId, roleId: programRoleId, scope: "DEPARTMENT", departmentId },
      { userId: coordinatorId, roleId: lifecycleRoleId, scope: "DEPARTMENT", departmentId },
    ],
  });

  return {
    suffix,
    password,
    passwordHash,
    departmentId,
    chairpersonId,
    coordinatorId,
    targetId,
    outsiderId,
    chairRoleId,
    programRoleId,
    lifecycleRoleId,
    chairpersonEmail: `${chairpersonId}@example.test`,
    coordinatorEmail: `${coordinatorId}@example.test`,
    targetEmail: `${targetId}@example.test`,
    targetName: `Final UAT Target Faculty ${suffix}`,
    async cleanup() {
      const authorizations = await prisma.facultyAccountAuthorization.findMany({
        where: {
          OR: [{ actorUserId: { in: accountIds } }, { targetUserId: { in: accountIds } }],
        },
        select: { id: true },
      });
      const entityIds = [...accountIds, ...authorizations.map((item) => item.id)];
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorUserId: { in: accountIds } }, { entityId: { in: entityIds } }],
        },
      });
      await prisma.facultyNotification.deleteMany({ where: { userId: { in: accountIds } } });
      await prisma.facultySuspensionHistory.deleteMany({ where: { userId: { in: accountIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: accountIds } } });
      await prisma.facultyAccountAuthorization.deleteMany({
        where: {
          OR: [{ actorUserId: { in: accountIds } }, { targetUserId: { in: accountIds } }],
        },
      });
      await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: accountIds } } });
      await prisma.facultyRolePermission.deleteMany({
        where: { roleId: { in: [chairRoleId, programRoleId, lifecycleRoleId] } },
      });
      await prisma.facultyRole.deleteMany({
        where: { id: { in: [chairRoleId, programRoleId, lifecycleRoleId] } },
      });
      await prisma.facultyProfile.deleteMany({ where: { userId: { in: accountIds } } });
      await prisma.user.deleteMany({ where: { id: { in: accountIds } } });
      await prisma.department.deleteMany({ where: { id: departmentId } });
    },
  };
}

function localDateTimeInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

type AccountPermission = "faculty.suspend" | "faculty.reactivate" | "faculty.suspension.view";

async function grantAccountPermissions(
  page: Page,
  targetId: string,
  officialId: string,
  permissions: AccountPermission[],
) {
  await page.goto(`/faculty/${targetId}/suspension`);
  for (const permission of permissions) {
    await page.getByLabel("Authorized Faculty").selectOption(officialId);
    await page.getByLabel("Permission").selectOption(permission);
    await page.getByRole("button", { name: "Grant Account Authority" }).click();
    await expect(
      page.locator(".notice").filter({ hasText: "authorization granted" }),
    ).toBeVisible();
  }
}

async function revokeAccountPermission(
  page: Page,
  officialEmail: string,
  permission: AccountPermission,
) {
  const row = page
    .getByRole("row")
    .filter({ hasText: officialEmail })
    .filter({ hasText: permission });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(page.locator(".notice").filter({ hasText: "authorization revoked" })).toBeVisible();
  await expect(row).toHaveCount(0);
}

test.describe("Stage 8 final authorization UAT", () => {
  test.describe.configure({ timeout: 120_000 });

  test("Administrator grants and revokes explicit account permissions", async ({
    page,
  }, testInfo) => {
    const records = await createFacultyFixture();
    mkdirSync(taskEvidenceDir, { recursive: true });
    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await page.goto("/faculty");
      await expect(page.getByRole("heading", { name: "Faculty Management" })).toBeVisible();
      await grantAccountPermissions(page, records.targetId, records.coordinatorId, [
        "faculty.suspension.view",
        "faculty.suspend",
        "faculty.reactivate",
      ]);
      await expect(page.getByRole("heading", { name: records.targetName })).toBeVisible();
      for (const permission of [
        "faculty.suspension.view",
        "faculty.suspend",
        "faculty.reactivate",
      ]) {
        await expect(
          page
            .getByRole("row")
            .filter({ hasText: records.coordinatorEmail })
            .filter({ hasText: permission }),
        ).toHaveCount(1);
      }
      await expect(
        page.getByText("View confidential suspension history and administrative reasons."),
      ).toBeVisible();
      await page.screenshot({
        path: resolve(taskEvidenceDir, `administrator-grants-${testInfo.project.name}.png`),
        fullPage: true,
      });

      for (const permission of [
        "faculty.suspension.view",
        "faculty.suspend",
        "faculty.reactivate",
      ] as const) {
        await revokeAccountPermission(page, records.coordinatorEmail, permission);
      }
      await expect(page.getByText("No explicit account delegates.")).toBeVisible();
      await page.screenshot({
        path: resolve(taskEvidenceDir, `administrator-revocations-${testInfo.project.name}.png`),
        fullPage: true,
      });
    } finally {
      await records.cleanup();
    }
  });

  test("Chairperson suspends and reactivates only an explicitly authorized target", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const records = await createFacultyFixture();
    const contexts: BrowserContext[] = [];
    mkdirSync(taskEvidenceDir, { recursive: true });
    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await grantAccountPermissions(page, records.targetId, records.chairpersonId, [
        "faculty.suspension.view",
        "faculty.suspend",
        "faculty.reactivate",
      ]);

      const chairContext = await browser.newContext({ baseURL });
      contexts.push(chairContext);
      const chair = await chairContext.newPage();
      await login(chair, records.chairpersonEmail, records.password);
      await chair.goto(`/faculty/${records.targetId}/suspension`);
      await expect(chair.getByRole("heading", { name: records.targetName })).toBeVisible();
      await expect(
        chair.getByRole("heading", { name: "Suspension History", exact: true }),
      ).toBeVisible();
      await chair.getByLabel("Administrative Reason").fill("Authorized Chairperson suspension");
      await chair.getByRole("button", { name: "Suspend Account" }).click();
      await expect(chair.locator(".notice").filter({ hasText: "suspended" })).toBeVisible();
      await expect(chair.locator(".status")).toHaveText("SUSPENDED");
      await chair.screenshot({
        path: resolve(taskEvidenceDir, `chairperson-suspended-${testInfo.project.name}.png`),
        fullPage: true,
      });

      await chair.getByLabel("Reactivation Reason").fill("Authorized Chairperson reactivation");
      await chair.getByRole("button", { name: "Reactivate Account" }).click();
      await expect(chair.locator(".notice").filter({ hasText: "reactivated" })).toBeVisible();
      await expect(chair.locator(".status")).toHaveText("ACTIVE");

      await chair.goto(`/faculty/${records.outsiderId}/suspension`);
      await expect(chair.locator(".notice.error")).toContainText("explicitly authorized");
      await expect(chair.getByRole("button", { name: "Suspend Account" })).toHaveCount(0);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await records.cleanup();
    }
  });

  test("Program Coordinator explicit account grants authorize account actions", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const records = await createFacultyFixture();
    const contexts: BrowserContext[] = [];
    mkdirSync(taskEvidenceDir, { recursive: true });
    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await grantAccountPermissions(page, records.targetId, records.coordinatorId, [
        "faculty.suspend",
        "faculty.reactivate",
      ]);
      await page.screenshot({
        path: resolve(taskEvidenceDir, `program-coordinator-grants-${testInfo.project.name}.png`),
        fullPage: true,
      });

      const coordinatorContext = await browser.newContext({ baseURL });
      contexts.push(coordinatorContext);
      const coordinator = await coordinatorContext.newPage();
      await login(coordinator, records.coordinatorEmail, records.password);
      await coordinator.goto(`/faculty/${records.targetId}/suspension`);
      await expect(coordinator.getByRole("heading", { name: records.targetName })).toBeVisible();
      await expect(coordinator.locator(".notice.error")).toHaveCount(0);
      await expect(
        coordinator.getByRole("heading", { name: "Confidential Suspension History" }),
      ).toBeVisible();
      await coordinator
        .getByLabel("Administrative Reason")
        .fill("Authorized coordinator suspension");
      await coordinator.getByRole("button", { name: "Suspend Account" }).click();
      await expect(coordinator.locator(".notice").filter({ hasText: "suspended" })).toBeVisible();
      await expect(coordinator.locator(".status")).toHaveText("SUSPENDED");

      await coordinator
        .getByLabel("Reactivation Reason")
        .fill("Authorized coordinator reactivation");
      await coordinator.getByRole("button", { name: "Reactivate Account" }).click();
      await expect(coordinator.locator(".notice").filter({ hasText: "reactivated" })).toBeVisible();
      await expect(coordinator.locator(".status")).toHaveText("ACTIVE");
      await expect(
        coordinator.getByRole("heading", { name: "Suspension History", exact: true }),
      ).toHaveCount(0);

      await grantAccountPermissions(page, records.targetId, records.coordinatorId, [
        "faculty.suspension.view",
      ]);
      await coordinator.reload();
      await expect(
        coordinator.getByRole("heading", { name: "Suspension History", exact: true }),
      ).toBeVisible();
      await expect(
        coordinator.getByText("Authorized coordinator suspension", { exact: true }),
      ).toBeVisible();
      await coordinator.screenshot({
        path: resolve(
          taskEvidenceDir,
          `program-coordinator-authorized-${testInfo.project.name}.png`,
        ),
        fullPage: true,
      });

      await coordinator.goto(`/faculty/${records.outsiderId}/suspension`);
      await expect(coordinator.locator(".notice.error")).toContainText("explicitly authorized");
      await expect(coordinator.getByRole("button", { name: "Suspend Account" })).toHaveCount(0);

      await page.goto(`/faculty/${records.targetId}/suspension`);
      await page.getByLabel("Administrative Reason").fill("Administrator-imposed suspension");
      await page.getByRole("button", { name: "Suspend Account" }).click();
      await expect(page.locator(".notice").filter({ hasText: "suspended" })).toBeVisible();
      await coordinator.goto(`/faculty/${records.targetId}/suspension`);
      await coordinator.getByLabel("Reactivation Reason").fill("Delegated override attempt");
      await coordinator.getByRole("button", { name: "Reactivate Account" }).click();
      await expect(coordinator.locator(".notice.error")).toContainText("Administrator-imposed");
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: records.targetId } })).status,
      ).toBe("SUSPENDED");
      await coordinator.screenshot({
        path: resolve(
          taskEvidenceDir,
          `program-coordinator-admin-protection-${testInfo.project.name}.png`,
        ),
        fullPage: true,
      });

      for (const permission of [
        "faculty.suspension.view",
        "faculty.suspend",
        "faculty.reactivate",
      ] as const) {
        await revokeAccountPermission(page, records.coordinatorEmail, permission);
      }
      expect(
        await prisma.facultyAccountAuthorization.count({
          where: { actorUserId: records.coordinatorId, targetUserId: records.targetId },
        }),
      ).toBe(0);
      await coordinator.goto(
        `/faculty/${records.targetId}/suspension?uat-revoked=${records.suffix}`,
      );
      await expect(coordinator.locator(".notice.error")).toContainText("explicitly authorized");
      await expect(coordinator.getByRole("button", { name: "Suspend Account" })).toHaveCount(0);
      await coordinator.screenshot({
        path: resolve(taskEvidenceDir, `program-coordinator-revoked-${testInfo.project.name}.png`),
        fullPage: true,
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await records.cleanup();
    }
  });

  test("suspension revokes an authenticated session before a protected operation", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const records = await createFacultyFixture();
    const contexts: BrowserContext[] = [];
    mkdirSync(evidenceDir, { recursive: true });
    try {
      const targetContext = await browser.newContext({ baseURL });
      contexts.push(targetContext);
      const target = await targetContext.newPage();
      await login(target, records.targetEmail, records.password);
      await expect(target.getByRole("heading", { name: /Welcome back,/ })).toBeVisible();

      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await page.goto(`/faculty/${records.targetId}/suspension`);
      await page
        .getByLabel("Administrative Reason")
        .fill("Concurrent active-session security check");
      await page.getByRole("button", { name: "Suspend Account" }).click();
      await expect(page.locator(".notice").filter({ hasText: "suspended" })).toBeVisible();
      await target.goto("/issued");
      await expect(target).toHaveURL(/\/login/);
      await expect(target.getByRole("heading", { name: "Issued Badges" })).toHaveCount(0);
      await target.screenshot({
        path: resolve(evidenceDir, `concurrent-suspension-denial-${testInfo.project.name}.png`),
        fullPage: true,
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await records.cleanup();
    }
  });

  test("background worker expires a due temporary suspension and preserves history", async ({
    page,
  }, testInfo) => {
    const records = await createFacultyFixture();
    mkdirSync(task02EvidenceDir, { recursive: true });
    let worker: ReturnType<typeof spawn> | undefined;
    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await page.goto(`/faculty/${records.targetId}/suspension`);
      await page
        .getByLabel("Administrative Reason")
        .fill("Automatic expiration browser UAT suspension");
      await page
        .getByLabel("Suspension Expiration (optional)")
        .fill(localDateTimeInput(new Date(Date.now() + 60 * 60 * 1000)));
      await page.getByRole("button", { name: "Suspend Account" }).click();
      await expect(page.locator(".notice").filter({ hasText: "suspended" })).toBeVisible();
      const suspension = await prisma.facultySuspensionHistory.findFirstOrThrow({
        where: { userId: records.targetId, action: "SUSPENDED" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      await prisma.facultySuspensionHistory.update({
        where: { id: suspension.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const databaseUrl = process.env.E2E_DATABASE_URL ?? process.env.TEST_DATABASE_URL;
      worker = spawn(resolve(process.cwd(), "node_modules/.bin/tsx"), ["src/worker.ts"], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl!,
          APP_URL: testInfo.project.use.baseURL ?? "http://127.0.0.1:3100",
          INSTITUTIONAL_TIMEZONE: "Asia/Manila",
          NOTIFICATION_POLL_INTERVAL_MS: "250",
          NOTIFICATION_CYCLE_TIMEOUT_MS: "10000",
          SMTP_HOST: "127.0.0.1",
          SMTP_PORT: "1",
          EMAIL_DELIVERY_MODE: "mailpit",
        },
        stdio: "ignore",
      });
      const deadline = Date.now() + 25_000;
      let status = "SUSPENDED";
      while (Date.now() < deadline) {
        status = (await prisma.user.findUniqueOrThrow({ where: { id: records.targetId } })).status;
        if (status === "ACTIVE") break;
        await new Promise((resolveWait) => setTimeout(resolveWait, 250));
      }
      expect(status).toBe("ACTIVE");
      await page.reload();
      await expect(page.locator(".status")).toHaveText("ACTIVE");
      const expiredRow = page.getByRole("row").filter({ hasText: "EXPIRED" });
      await expect(expiredRow).toHaveCount(1);
      await expect(expiredRow).toContainText("Temporary suspension expired automatically.");
      await expect(
        page.getByRole("row").filter({ hasText: "Automatic expiration browser UAT suspension" }),
      ).toHaveCount(1);
      await page.screenshot({
        path: resolve(task02EvidenceDir, `automatic-expiration-${testInfo.project.name}.png`),
        fullPage: true,
      });
    } finally {
      if (worker && worker.exitCode === null) {
        worker.kill("SIGTERM");
        await new Promise<void>((resolveExit) => {
          worker!.once("exit", () => resolveExit());
          setTimeout(resolveExit, 5_000);
        });
      }
      await records.cleanup();
    }
  });

  test("time-limited suspension denies login before expiry and restores it afterward", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const records = await createFacultyFixture();
    const contexts: BrowserContext[] = [];
    mkdirSync(evidenceDir, { recursive: true });
    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await page.goto(`/faculty/${records.targetId}/suspension`);
      await page.getByLabel("Administrative Reason").fill("Time-limited browser UAT suspension");
      await page
        .getByLabel("Suspension Expiration (optional)")
        .fill(localDateTimeInput(new Date(Date.now() + 60 * 60 * 1000)));
      await page.getByRole("button", { name: "Suspend Account" }).click();
      await expect(page.locator(".notice").filter({ hasText: "suspended" })).toBeVisible();

      const targetContext = await browser.newContext({ baseURL });
      contexts.push(targetContext);
      const target = await targetContext.newPage();
      await target.goto("/login");
      await target.getByLabel("Institutional Email").fill(records.targetEmail);
      await target.getByLabel("Password").fill(records.password);
      await target.getByRole("button", { name: "Sign In Securely" }).click();
      await expect(
        target.getByRole("alert").filter({ hasText: "Invalid email or password." }),
      ).toBeVisible();
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: records.targetId } })).status,
      ).toBe("SUSPENDED");

      const suspension = await prisma.facultySuspensionHistory.findFirstOrThrow({
        where: { userId: records.targetId, action: "SUSPENDED" },
        orderBy: { createdAt: "desc" },
      });
      await prisma.facultySuspensionHistory.update({
        where: { id: suspension.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await login(target, records.targetEmail, records.password);
      const restored = await prisma.user.findUniqueOrThrow({ where: { id: records.targetId } });
      expect(restored.status).toBe("ACTIVE");
      expect(restored.passwordHash).toBe(records.passwordHash);
      await target.screenshot({
        path: resolve(evidenceDir, `time-limited-restored-${testInfo.project.name}.png`),
        fullPage: true,
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await records.cleanup();
    }
  });
  test("Administrator configures durable backup notification settings and visibility", async ({
    page,
    browser,
  }, testInfo) => {
    const startedAt = new Date();
    const administrator = await prisma.user.findUniqueOrThrow({
      where: { email: fixture.E2E_ADMIN_EMAIL },
      select: { id: true, name: true },
    });
    const previous = await prisma.backupNotificationSettings.findUnique({
      where: { id: "default" },
    });
    mkdirSync(task03EvidenceDir, { recursive: true });
    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await page.goto("/backups");
      await expect(page.getByRole("heading", { name: "Backup & Restore" })).toBeVisible();
      await expect(page.getByText(/Reachable: yes · Status: ready/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Backup Notifications" })).toBeVisible();

      const deniedContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
      try {
        const deniedPage = await deniedContext.newPage();
        await login(deniedPage, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
        await deniedPage.goto("/backups");
        await expect(deniedPage).toHaveURL(/\/dashboard$/);
      } finally {
        await deniedContext.close();
      }

      const enabled = page.getByRole("checkbox", { name: "Backup email notifications enabled" });
      if (!(await enabled.isChecked())) await enabled.check();
      const successToggle = page.getByRole("checkbox", { name: "Successful backup completion" });
      const desiredSuccess = !(await successToggle.isChecked());
      if (desiredSuccess) await successToggle.check();
      else await successToggle.uncheck();
      await page.locator(`input[name="recipientUserIds"][value="${administrator.id}"]`).check();
      await page.getByRole("button", { name: "Save Notification Settings" }).click();
      await expect(
        page.locator(".notice").filter({ hasText: "notification settings updated" }),
      ).toBeVisible();

      const persisted = await prisma.backupNotificationSettings.findUniqueOrThrow({
        where: { id: "default" },
      });
      expect(persisted.notifyOnSuccess).toBe(desiredSuccess);
      expect(persisted.recipientUserIds).toContain(administrator.id);
      await page.screenshot({
        path: resolve(
          task03EvidenceDir,
          `backup-notification-settings-${testInfo.project.name}.png`,
        ),
        fullPage: true,
      });

      await page.goto("/notifications");
      await expect(page.getByRole("heading", { name: "Backup & Restore Alerts" })).toBeVisible();
      await expect(page.getByText("No backup notification alerts found.")).toBeVisible();
      await page.screenshot({
        path: resolve(
          task03EvidenceDir,
          `backup-notification-visibility-${testInfo.project.name}.png`,
        ),
        fullPage: true,
      });
    } finally {
      if (previous) {
        await prisma.backupNotificationSettings.update({
          where: { id: "default" },
          data: {
            enabled: previous.enabled,
            notifyOnSuccess: previous.notifyOnSuccess,
            notifyOnFailure: previous.notifyOnFailure,
            notifyOnVerificationFailure: previous.notifyOnVerificationFailure,
            notifyOnStorageWarning: previous.notifyOnStorageWarning,
            notifyOnRestoreDrill: previous.notifyOnRestoreDrill,
            cooldownMinutes: previous.cooldownMinutes,
            recipientUserIds: previous.recipientUserIds as never,
            updatedByUserId: previous.updatedByUserId,
          },
        });
      } else {
        await prisma.backupNotificationSettings.deleteMany({ where: { id: "default" } });
      }
      await prisma.auditLog.deleteMany({
        where: {
          actorUserId: administrator.id,
          action: "backup.notification_settings_updated",
          createdAt: { gte: startedAt },
        },
      });
    }
  });
});
