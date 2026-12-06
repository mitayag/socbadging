import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD", string>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;

const evidence = resolve(process.cwd(), "docs/evidence/v1.1.12");
const suffix = `${Date.now()}`.slice(-7);

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function cleanup(email: string) {
  const prisma = getE2ePrisma();
  const user = await prisma.user.findUnique({
    where: { normalizedEmail: email },
    select: { id: true },
  });
  if (!user) return;
  await prisma.facultyNotification.deleteMany({ where: { userId: user.id } });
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

test.describe("v1.1.12 faculty creation without operator password", () => {
  test("removes the temporary password and creates a pending activation account", async ({
    page,
    request,
  }, testInfo) => {
    const project = testInfo.project.name;
    const email = `v1112-created-${project}-${suffix}@example.test`;
    const evidenceDirectory = evidence;
    mkdirSync(evidenceDirectory, { recursive: true });
    await cleanup(email);

    try {
      await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
      await page.goto("/faculty");
      const createPanel = page.locator("details", { hasText: "Create Faculty Account" });
      await createPanel.locator("summary").click();
      const form = createPanel.locator("form.form-grid");
      await expect(form).toBeVisible();

      await expect(createPanel.getByLabel("Temporary Password")).toHaveCount(0);
      await expect(form.locator('input[name="temporaryPassword"]')).toHaveCount(0);
      await expect(
        form.getByText(
          "An activation email will automatically be sent to the faculty member. They will create their personal password when activating their account.",
          { exact: true },
        ),
      ).toBeVisible();

      const columns = await form.evaluate((element) => {
        const count = getComputedStyle(element)
          .gridTemplateColumns.split(" ")
          .filter(Boolean).length;
        return {
          count,
          overflow: element.scrollWidth > element.clientWidth + 1,
        };
      });
      expect(columns.count).toBe(project === "desktop" ? 2 : 1);
      expect(columns.overflow).toBe(false);

      await page.screenshot({
        path: resolve(evidenceDirectory, `faculty-create-${project}.png`),
        fullPage: true,
      });

      await form.getByLabel("Full Name").fill(`V1112 Faculty ${project} ${suffix}`);
      await form.getByLabel("Email").fill(email);
      await form.getByLabel("Employee ID").fill(`V1112-${project}-${suffix}`);
      await form.getByLabel("Title").fill("Instructor");
      await form.getByRole("button", { name: "Create Faculty" }).click();
      await expect(page.getByText("Faculty account created successfully.")).toBeVisible();

      const prisma = getE2ePrisma();
      const created = await prisma.user.findUniqueOrThrow({ where: { normalizedEmail: email } });
      expect(created.role).toBe("FACULTY");
      expect(created.status).toBe("ACTIVE");
      expect(created.loginStatus).toBe("CONFIRMED_NEVER");
      expect(created.mustChangePassword).toBe(true);
      const notification = await prisma.facultyNotification.findFirstOrThrow({
        where: { userId: created.id, type: "WELCOME" },
      });
      expect(notification.status).toBe("PENDING");

      const rejected = await request.post("/api/auth/login", {
        data: { email, password: "OperatorSupplied!2026", portal: "staff" },
        headers: { origin: new URL(page.url()).origin },
      });
      expect(rejected.status()).toBe(401);

      await page.goto("/faculty");
      const createAgain = page.locator("details", { hasText: "Create Faculty Account" });
      await createAgain.locator("summary").click();
      await createAgain.getByLabel("Full Name").fill(`V1112 Duplicate ${project}`);
      await createAgain.getByLabel("Email").fill(email);
      await createAgain.getByRole("button", { name: "Create Faculty" }).click();
      await expect(
        page.getByText("A faculty account with this email already exists."),
      ).toBeVisible();
    } finally {
      await cleanup(email);
    }
  });
});
