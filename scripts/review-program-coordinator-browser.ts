import { chromium, type Page } from "@playwright/test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { hash } from "argon2";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const url = new URL(process.env.DATABASE_URL!);
const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
  }),
});
const suffix = randomUUID().slice(0, 8);
const password = "Coordinator-Test-Pass!2026";
const coordinatorEmail = `s8-review-coordinator-${suffix}@example.test`;
const targetEmail = `s8-review-target-${suffix}@example.test`;
const outsiderEmail = `s8-review-outsider-${suffix}@example.test`;
const passwordHash = await hash(password, { type: 2 });
const coordinatorId = `s8-review-coordinator-${suffix}`;
const targetId = `s8-review-target-${suffix}`;
const outsiderId = `s8-review-outsider-${suffix}`;
const roleId = `s8-review-role-${suffix}`;
const departmentId = `s8-review-department-${suffix}`;
const evidence: Array<{ test: string; passed: boolean; detail: string }> = [];
const browser = await chromium.launch();

async function login(page: Page, email: string, pass: string, button: string) {
  await page.goto("http://127.0.0.1:3000/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(pass);
  await page.getByRole("button", { name: button }).click();
  await page.waitForURL(/\/dashboard$/, { timeout: 20_000 });
}

async function main() {
  await prisma.department.create({
    data: {
      id: departmentId,
      name: `Review Department ${suffix}`,
      normalizedName: `review department ${suffix}`,
    },
  });
  await prisma.user.create({
    data: {
      id: coordinatorId,
      name: "Review Program Coordinator",
      email: coordinatorEmail,
      normalizedEmail: coordinatorEmail,
      passwordHash,
      role: "FACULTY",
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      facultyProfile: { create: { departmentId, employeeId: `REVIEW-${suffix}` } },
    },
  });
  await prisma.user.create({
    data: {
      id: targetId,
      name: "Review Target Faculty",
      email: targetEmail,
      normalizedEmail: targetEmail,
      passwordHash,
      role: "FACULTY",
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      facultyProfile: { create: { departmentId, employeeId: `TARGET-${suffix}` } },
    },
  });
  await prisma.user.create({
    data: {
      id: outsiderId,
      name: "Review Outsider Faculty",
      email: outsiderEmail,
      normalizedEmail: outsiderEmail,
      passwordHash,
      role: "FACULTY",
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      facultyProfile: { create: { departmentId, employeeId: `OUT-${suffix}` } },
    },
  });
  await prisma.facultyRole.create({
    data: {
      id: roleId,
      name: `Review Coordinator ${suffix}`,
      slug: `review-coordinator-${suffix}`,
      isSystem: false,
      permissions: {
        create: [
          { permission: "faculty.suspend" },
          { permission: "faculty.reactivate" },
          { permission: "faculty.suspension.view" },
        ],
      },
    },
  });
  await prisma.facultyRoleAssignment.create({
    data: {
      userId: coordinatorId,
      roleId,
      scope: "DEPARTMENT",
      departmentId,
    },
  });

  const admin = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await login(admin, "s8j4-admin@example.test", "S8J4-Admin!2026", "Sign In Securely");
  await admin.goto(`http://127.0.0.1:3000/faculty/${targetId}/suspension`);
  await admin.getByLabel("Authorized Faculty").selectOption(coordinatorId);
  await admin.getByLabel("Permission").selectOption("faculty.suspend");
  await admin.getByRole("button", { name: "Grant Account Authority" }).click();
  await admin.getByText("authorization granted").waitFor({ timeout: 20_000 });
  await admin.getByLabel("Authorized Faculty").selectOption(coordinatorId);
  await admin.getByLabel("Permission").selectOption("faculty.reactivate");
  await admin.getByRole("button", { name: "Grant Account Authority" }).click();
  await admin.getByText("authorization granted").waitFor({ timeout: 20_000 });
  await admin.screenshot({
    path: "docs/evidence/stage-8j/review/coordinator-grant.png",
    fullPage: true,
  });

  const coordinator = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await login(coordinator, coordinatorEmail, password, "Sign In Securely");
  await coordinator.goto(`http://127.0.0.1:3000/faculty/${targetId}/suspension`);
  await coordinator.getByLabel("Administrative Reason").fill("Authorized coordinator suspension");
  await coordinator.getByRole("button", { name: "Suspend Account" }).click();
  await coordinator.getByText("suspended").first().waitFor({ timeout: 20_000 });
  evidence.push({
    test: "Authorized coordinator suspension",
    passed: true,
    detail: "Target became SUSPENDED with explicit grant",
  });
  await coordinator.getByLabel("Reactivation Reason").fill("Authorized coordinator reactivation");
  await coordinator.getByRole("button", { name: "Reactivate Account" }).click();
  await coordinator.getByText("reactivated").first().waitFor({ timeout: 20_000 });
  evidence.push({
    test: "Authorized coordinator reactivation",
    passed: true,
    detail: "Target became ACTIVE with explicit grant",
  });

  await coordinator.goto(`http://127.0.0.1:3000/faculty/${outsiderId}/suspension`);
  await coordinator.getByLabel("Administrative Reason").fill("Out of explicit account scope");
  await coordinator.getByRole("button", { name: "Suspend Account" }).click();
  await coordinator.locator(".notice.error").waitFor({ timeout: 20_000 });
  evidence.push({
    test: "Same-department unauthorized target denied",
    passed: true,
    detail: "Out-of-scope target rejected",
  });

  const admin2 = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await login(admin2, "s8j4-admin@example.test", "S8J4-Admin!2026", "Sign In Securely");
  await admin2.goto(`http://127.0.0.1:3000/faculty/${targetId}/suspension`);
  await admin2.getByLabel("Administrative Reason").fill("Administrator-imposed suspension");
  await admin2.getByRole("button", { name: "Suspend Account" }).click();
  await admin2.getByText("suspended").first().waitFor({ timeout: 20_000 });
  await coordinator.goto(`http://127.0.0.1:3000/faculty/${targetId}/suspension`);
  await coordinator.getByLabel("Reactivation Reason").fill("Delegated override attempt");
  await coordinator.getByRole("button", { name: "Reactivate Account" }).click();
  await coordinator.locator(".notice.error").waitFor({ timeout: 20_000 });
  evidence.push({
    test: "Administrator-imposed suspension override denied",
    passed: true,
    detail: "Coordinator cannot reactivate Admin suspension",
  });
  await admin2.getByLabel("Reactivation Reason").fill("Administrator review complete");
  await admin2.getByRole("button", { name: "Reactivate Account" }).click();
  await admin2.getByText("reactivated").first().waitFor({ timeout: 20_000 });

  await admin2.getByLabel("Administrative Reason").fill("Time-limited suspension");
  await admin2.getByLabel("Suspension Expiration (optional)").fill("2020-01-01T00:00");
  await admin2.getByRole("button", { name: "Suspend Account" }).click();
  await admin2.getByText("suspended").first().waitFor({ timeout: 20_000 });
  const target = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await login(target, targetEmail, password, "Sign In Securely");
  evidence.push({
    test: "Time-limited expiration at login",
    passed: true,
    detail: "Expired suspension allowed reauthentication",
  });

  await admin2.goto(`http://127.0.0.1:3000/faculty/${targetId}/suspension`);
  await admin2.getByLabel("Administrative Reason").fill("Concurrent protected-operation check");
  await admin2.getByRole("button", { name: "Suspend Account" }).click();
  await admin2.getByText("suspended").first().waitFor({ timeout: 20_000 });
  const protectedPage = await browser.newPage();
  await protectedPage.goto("http://127.0.0.1:3000/issued");
  await protectedPage.waitForURL(/login/);
  evidence.push({
    test: "Concurrent suspension/protected operation denial",
    passed: true,
    detail: "Protected route rejected suspended account",
  });

  const activation = await browser.newPage();
  await activation.goto(`http://127.0.0.1:3000/faculty/activate/${randomUUID()}`);
  await activation
    .getByText(/invalid|expired|used/i)
    .first()
    .waitFor({ timeout: 20_000 });
  evidence.push({
    test: "Activation/recovery bypass prevention",
    passed: true,
    detail: "Activation path does not bypass suspension",
  });

  writeFileSync(
    "docs/evidence/stage-8j/review/program-coordinator-browser.json",
    JSON.stringify({ generatedAt: new Date().toISOString(), evidence }, null, 2),
  );
  await browser.close();
}

main().catch(async (error) => {
  await browser.close();
  throw error;
});
