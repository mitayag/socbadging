import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Locator, Page } from "@playwright/test";

import { getE2ePrisma } from "./db";
import { expect, test } from "./test-base";

type Fixture = Record<
  | "E2E_ADMIN_EMAIL"
  | "E2E_ADMIN_PASSWORD"
  | "E2E_FACULTY_EMAIL"
  | "E2E_FACULTY_PASSWORD"
  | "E2E_CLASS_ID"
  | "E2E_MANAGEMENT_STUDENT_NUMBER"
  | "E2E_MANAGEMENT_STUDENT_EMAIL",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/v1.1.11");
const suffix = `${Date.now()}`.slice(-6);
const longFacultyName = `Faculty${"X".repeat(64)}${suffix}`;
const longStudentFirst = `Student${"Y".repeat(60)}${suffix}`;
const longStudentEmail = `${"z".repeat(60)}-${suffix}@example.test`;
const longClassTitle = `Class${"Q".repeat(66)}${suffix}`;
const longDepartmentName = `Department${"D".repeat(58)}${suffix}`;
const longDepartmentCode = `V1111-${suffix}`;
const activeTargetEmail = `v1111-active-${suffix}@example.test`;
const activeTargetName = `Support${"A".repeat(60)}${suffix}`;
const suspendedTargetEmail = `v1111-suspended-${suffix}@example.test`;
const suspendedTargetName = `Suspended${"B".repeat(60)}${suffix}`;

const preFixDefectStyle = `
  .faculty-dialog { white-space: nowrap !important; }
  .faculty-dialog-form { grid-template-columns: none !important; }
  .faculty-dialog-form > * { min-width: auto !important; }
  .faculty-dialog .dialog-heading { min-width: auto !important; }
  .faculty-dialog .dialog-heading > div { min-width: auto !important; }
  .faculty-dialog h2,
  .faculty-dialog p,
  .faculty-dialog dd,
  .faculty-dialog dt,
  .faculty-dialog label,
  .faculty-dialog .field { overflow-wrap: normal !important; }
`;

type DialogMetrics = {
  failures: string[];
  whiteSpace: string;
  formScrollWidth: number;
  formClientWidth: number;
  formScrollLeft: number;
  titleText: string;
  viewport: { width: number; height: number };
};

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function collectDialogMetrics(page: Page): Promise<DialogMetrics> {
  return page
    .locator("dialog[open]")
    .last()
    .evaluate((dlg) => {
      const failures: string[] = [];
      const dialog = dlg as HTMLDialogElement;
      const dialogStyle = getComputedStyle(dialog);
      const dialogRect = dialog.getBoundingClientRect();
      const viewport = { width: window.innerWidth, height: window.innerHeight };

      if (!dialog.matches(":modal")) failures.push("dialog is not in the native modal top layer");
      if (dialogStyle.position !== "fixed") {
        failures.push(`dialog position is ${dialogStyle.position}, expected fixed`);
      }
      if (
        dialogRect.left < -0.5 ||
        dialogRect.top < -0.5 ||
        dialogRect.right > viewport.width + 0.5 ||
        dialogRect.bottom > viewport.height + 0.5
      ) {
        failures.push(
          `dialog bounds ${dialogRect.left},${dialogRect.top},${dialogRect.right},${dialogRect.bottom} outside ${viewport.width}x${viewport.height}`,
        );
      }
      if (
        Math.abs(dialogRect.left + dialogRect.width / 2 - viewport.width / 2) > 2 ||
        Math.abs(dialogRect.top + dialogRect.height / 2 - viewport.height / 2) > 2
      ) {
        failures.push("dialog is not centered within the viewport");
      }
      if (dialogStyle.whiteSpace !== "normal") {
        failures.push(`dialog inherited white-space ${dialogStyle.whiteSpace}`);
      }
      if (document.documentElement.scrollWidth - document.documentElement.clientWidth > 1) {
        failures.push("document has horizontal overflow");
      }

      const labelledBy = dialog.getAttribute("aria-labelledby");
      const titleText = labelledBy
        ? (document.getElementById(labelledBy)?.textContent?.trim() ?? "")
        : "";
      if (!labelledBy || !titleText) failures.push("dialog has no accessible title text");
      const describedBy = dialog.getAttribute("aria-describedby");
      if (describedBy && !document.getElementById(describedBy)?.textContent?.trim()) {
        failures.push("dialog description is empty");
      }

      const form = dialog.querySelector<HTMLElement>(".faculty-dialog-form");
      if (!form) {
        failures.push("dialog has no .faculty-dialog-form content region");
        return {
          failures,
          whiteSpace: dialogStyle.whiteSpace,
          formScrollWidth: 0,
          formClientWidth: 0,
          formScrollLeft: 0,
          titleText,
          viewport,
        };
      }

      const formStyle = getComputedStyle(form);
      const formRect = form.getBoundingClientRect();
      const contentLeft = formRect.left + parseFloat(formStyle.paddingLeft);
      const contentRight = formRect.right - parseFloat(formStyle.paddingRight);

      if (form.scrollWidth > form.clientWidth + 1) {
        failures.push(
          `form scrollWidth ${form.scrollWidth} exceeds clientWidth ${form.clientWidth}`,
        );
      }
      if (form.scrollLeft > 0)
        failures.push(`form is horizontally scrolled by ${form.scrollLeft}px`);

      const isInsideHorizontalScroller = (element: Element) => {
        let parent = element.parentElement;
        while (parent && parent !== form) {
          const style = getComputedStyle(parent);
          if (
            (style.overflowX === "auto" || style.overflowX === "scroll") &&
            parent.scrollWidth > parent.clientWidth + 1
          ) {
            return true;
          }
          parent = parent.parentElement;
        }
        return false;
      };

      for (const element of form.querySelectorAll(".eyebrow, h2, h3, p, dd, dt, li")) {
        if (!(element instanceof HTMLElement) || isInsideHorizontalScroller(element)) continue;
        const range = document.createRange();
        range.selectNodeContents(element);
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width < 1 || rect.height < 1) continue;
          if (rect.left < contentLeft - 1 || rect.right > contentRight + 1) {
            failures.push(
              `text fragment "${(element.textContent ?? "").trim().slice(0, 40)}" spans ${rect.left.toFixed(1)}-${rect.right.toFixed(1)} outside content ${contentLeft.toFixed(1)}-${contentRight.toFixed(1)}`,
            );
          }
        }
      }

      for (const element of form.querySelectorAll(
        "input:not([type='hidden']), textarea, select, .reset-option, .account-details, .roster-selected-list, .dialog-heading > button, .dialog-actions > button",
      )) {
        if (!(element instanceof HTMLElement) || isInsideHorizontalScroller(element)) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        if (rect.left < contentLeft - 1 || rect.right > contentRight + 1) {
          failures.push(
            `${element.tagName}.${element.className || "(no class)"} spans ${rect.left.toFixed(1)}-${rect.right.toFixed(1)} outside content ${contentLeft.toFixed(1)}-${contentRight.toFixed(1)}`,
          );
        }
      }

      const actions = form.querySelector<HTMLElement>(".dialog-actions");
      if (actions) {
        form.scrollTop = form.scrollHeight;
        const actionRect = actions.getBoundingClientRect();
        if (actionRect.bottom > viewport.height + 1 || actionRect.top < -1) {
          failures.push("dialog actions are not reachable by vertical scrolling");
        }
        for (const button of actions.querySelectorAll("button")) {
          const rect = button.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1)
            failures.push("dialog action button is not visible");
        }
        form.scrollTop = 0;
      }

      if (formStyle.overflowY !== "auto" && formStyle.overflowY !== "scroll") {
        failures.push(`form overflow-y is ${formStyle.overflowY}, expected auto or scroll`);
      }

      return {
        failures,
        whiteSpace: dialogStyle.whiteSpace,
        formScrollWidth: form.scrollWidth,
        formClientWidth: form.clientWidth,
        formScrollLeft: form.scrollLeft,
        titleText,
        viewport,
      };
    });
}

async function assertDialog(page: Page, label: string) {
  const metrics = await collectDialogMetrics(page);
  expect(
    metrics.failures,
    `${label} at ${metrics.viewport.width}x${metrics.viewport.height}`,
  ).toEqual([]);
  return metrics;
}

async function screenshot(page: Page, name: string) {
  mkdirSync(evidence, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.screenshot({ path: resolve(evidence, name) });
}

async function closeTopDialog(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

async function openDialog(page: Page, trigger: Locator, label: string) {
  await expect(trigger).toBeVisible();
  // The filter form performs a client-side navigation. The server-rendered
  // trigger can be visible before its React handler is hydrated, so retry the
  // click until the client component responds.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await page.locator("dialog[open]").count()) > 0) break;
    await trigger.click({ timeout: 2_000 }).catch(() => undefined);
    await page.waitForTimeout(150);
  }
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  return assertDialog(page, label);
}

async function rowFor(page: Page, text: string) {
  return page.locator("tbody tr").filter({ hasText: text }).first();
}

test.describe.serial("v1.1.11 system-wide dialog layout", () => {
  test.beforeAll(async () => {
    const prisma = getE2ePrisma();
    await prisma.user.update({
      where: { normalizedEmail: fixture.E2E_FACULTY_EMAIL.toLowerCase() },
      data: { name: longFacultyName },
    });
    await prisma.student.update({
      where: { studentNumber: fixture.E2E_MANAGEMENT_STUDENT_NUMBER },
      data: {
        firstName: longStudentFirst,
        lastName: "Layout",
        email: longStudentEmail,
      },
    });
    await prisma.class.update({
      where: { id: fixture.E2E_CLASS_ID },
      data: { title: longClassTitle },
    });
    await prisma.department.deleteMany({
      where: { normalizedName: longDepartmentName.toLowerCase() },
    });
    await prisma.department.create({
      data: {
        name: longDepartmentName,
        normalizedName: longDepartmentName.toLowerCase(),
        code: longDepartmentCode,
        description: "Disposable department for shared confirmation dialog layout verification.",
      },
    });
    await prisma.user.deleteMany({
      where: { normalizedEmail: { in: [activeTargetEmail, suspendedTargetEmail] } },
    });
    await prisma.user.create({
      data: {
        name: activeTargetName,
        email: activeTargetEmail,
        normalizedEmail: activeTargetEmail,
        passwordHash: "e2e-no-login",
        role: "FACULTY",
        status: "ACTIVE",
        loginStatus: "CONFIRMED_NEVER",
        facultyProfile: { create: { employeeId: `V1111-A-${suffix}` } },
      },
    });
    await prisma.user.create({
      data: {
        name: suspendedTargetName,
        email: suspendedTargetEmail,
        normalizedEmail: suspendedTargetEmail,
        passwordHash: "e2e-no-login",
        role: "FACULTY",
        status: "SUSPENDED",
        loginStatus: "PREVIOUSLY_LOGGED_IN",
        firstLoginAt: new Date(),
        lastLoginAt: new Date(),
        facultyProfile: { create: { employeeId: `V1111-S-${suffix}` } },
      },
    });
  });

  test.afterAll(async () => {
    const prisma = getE2ePrisma();
    await prisma.user.update({
      where: { normalizedEmail: fixture.E2E_FACULTY_EMAIL.toLowerCase() },
      data: { name: "E2E Faculty" },
    });
    await prisma.student.update({
      where: { studentNumber: fixture.E2E_MANAGEMENT_STUDENT_NUMBER },
      data: {
        firstName: "Management",
        lastName: "Student",
        email: fixture.E2E_MANAGEMENT_STUDENT_EMAIL,
      },
    });
    await prisma.class.update({
      where: { id: fixture.E2E_CLASS_ID },
      data: { title: "Phase 6 E2E" },
    });
    await prisma.department.deleteMany({
      where: { normalizedName: longDepartmentName.toLowerCase() },
    });
    await prisma.user.deleteMany({
      where: { normalizedEmail: { in: [activeTargetEmail, suspendedTargetEmail] } },
    });
  });

  test("reproduces the original defect before asserting the correction", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/faculty");
    await page.addStyleTag({ content: preFixDefectStyle });

    const row = await rowFor(page, longFacultyName);
    await row.getByTitle("Delete faculty account").click();
    const deletion = await collectDialogMetrics(page);
    expect(deletion.failures.length, "pre-fix deletion defect is detectable").toBeGreaterThan(0);
    await screenshot(page, "before-faculty-delete-desktop.png");
    await page.keyboard.press("Escape");

    await row.getByTitle("Suspend account").click();
    const suspension = await collectDialogMetrics(page);
    expect(suspension.failures.length, "pre-fix suspension defect is detectable").toBeGreaterThan(
      0,
    );
    await screenshot(page, "before-faculty-suspend-desktop.png");
    await page.keyboard.press("Escape");
  });

  test("UAT-05-001 and UAT-05-002 dialogs are fully visible on desktop and mobile", async ({
    page,
  }) => {
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/faculty");

    for (const viewport of [
      { name: "desktop", width: 1440, height: 900 },
      { name: "mobile", width: 390, height: 844 },
      { name: "narrow", width: 320, height: 568 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const row = await rowFor(page, longFacultyName);

      await row.getByTitle("Delete faculty account").click();
      await assertDialog(page, `faculty-delete-${viewport.name}`);
      if (viewport.name === "desktop" || viewport.name === "mobile") {
        await screenshot(page, `after-faculty-delete-${viewport.name}.png`);
      }
      await closeTopDialog(page);

      await row.getByTitle("Suspend account").click();
      await assertDialog(page, `faculty-suspend-${viewport.name}`);
      if (viewport.name === "desktop" || viewport.name === "mobile") {
        await screenshot(page, `after-faculty-suspend-${viewport.name}.png`);
      }
      await closeTopDialog(page);
    }
  });

  test("faculty management edit and reset dialogs are fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/faculty");
    const row = await rowFor(page, longFacultyName);

    await openDialog(page, row.getByTitle("Edit faculty details"), "faculty-edit");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Reset access"), "faculty-reset");
    await closeTopDialog(page);
  });

  test("faculty support details, reset, resend, suspend and reactivate dialogs are fully visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/faculty-support");

    await page.getByLabel("Search faculty").fill(activeTargetName);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(
      page.getByRole("region", { name: "Faculty support accounts table" }),
    ).toContainText(activeTargetName);
    let row = await rowFor(page, activeTargetName);

    await openDialog(page, row.getByTitle("View account details"), "support-details");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Reset faculty password"), "support-reset");
    await closeTopDialog(page);
    await openDialog(
      page,
      row.getByTitle("Resend activation instructions"),
      "support-resend-activation",
    );
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Suspend faculty account"), "support-suspend");
    if (page.viewportSize()?.width === 1366) {
      await screenshot(page, "after-faculty-support-suspend-desktop.png");
    }
    await closeTopDialog(page);

    await page.getByLabel("Search faculty").fill(suspendedTargetName);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(
      page.getByRole("region", { name: "Faculty support accounts table" }),
    ).toContainText(suspendedTargetName);
    row = await rowFor(page, suspendedTargetName);
    await openDialog(page, row.getByTitle("Reactivate faculty account"), "support-reactivate");
    await closeTopDialog(page);
  });

  test("student management account dialogs are fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/students");
    await page.getByLabel("Search students").fill(fixture.E2E_MANAGEMENT_STUDENT_NUMBER);
    await page.getByRole("button", { name: "Apply" }).click();
    const row = await rowFor(page, longStudentFirst);

    await openDialog(page, row.getByTitle("Edit student details"), "student-edit");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Suspend portal account"), "student-suspend");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Delete portal account"), "student-delete");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Reset student password"), "student-reset-main");
    await page.getByRole("button", { name: "Send Reset Link", exact: true }).click();
    await expect(page.locator("dialog[open]")).toHaveCount(2);
    await page
      .locator("dialog[open]")
      .last()
      .evaluate((dialog) => {
        (dialog as HTMLDialogElement).close();
      });
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await page.getByLabel("Your Current Password").fill(fixture.E2E_ADMIN_PASSWORD);
    await page.getByLabel("New Password", { exact: true }).fill("V1111-Dialog-Layout-Password");
    await page.getByLabel("Confirm New Password").fill("V1111-Dialog-Layout-Password");
    await page.getByRole("button", { name: "Reset Password", exact: true }).click();
    await expect(page.locator("dialog[open]")).toHaveCount(2);
    await assertDialog(page, "student-reset-confirm");
    await page
      .locator("dialog[open]")
      .last()
      .evaluate((dialog) => {
        (dialog as HTMLDialogElement).close();
      });
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await closeTopDialog(page);
  });

  test("class edit and status dialogs are fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto("/classes");
    await page.getByLabel("Search classes").fill(longClassTitle);
    await page.getByRole("button", { name: "Apply" }).click();
    const row = await rowFor(page, longClassTitle);

    await openDialog(page, row.getByTitle("Edit class"), "class-edit");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Archive class"), "class-status");
    await closeTopDialog(page);
  });

  test("roster row and bulk dialogs are fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto(`/classes/${fixture.E2E_CLASS_ID}/students`);
    const row = await rowFor(page, longStudentFirst);

    await openDialog(page, row.getByTitle("Edit roster student"), "roster-edit");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Remove from class"), "roster-status");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Resend welcome email"), "roster-resend");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("View portal account details"), "roster-details");
    await closeTopDialog(page);
    await openDialog(page, row.getByTitle("Reset student password"), "roster-reset-main");
    await page.getByRole("button", { name: "Send Reset Link", exact: true }).click();
    await expect(page.locator("dialog[open]")).toHaveCount(2);
    await assertDialog(page, "roster-reset-email-confirm");
    await page
      .locator("dialog[open]")
      .last()
      .evaluate((dialog) => {
        (dialog as HTMLDialogElement).close();
      });
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await closeTopDialog(page);

    await page
      .getByRole("checkbox", { name: /Select .+/ })
      .first()
      .check();
    await openDialog(
      page,
      page.getByRole("button", { name: "Remove Selected" }),
      "roster-bulk-remove",
    );
    await screenshot(page, "after-roster-bulk-desktop.png");
    await closeTopDialog(page);
  });

  test("shared confirmation dialog is fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/departments");
    await page.getByPlaceholder("Search name, code or description").fill(longDepartmentName);
    await page.getByRole("button", { name: "Filter" }).click();
    const row = await rowFor(page, longDepartmentName);
    await openDialog(
      page,
      row.getByRole("button", { name: "Archive", exact: true }),
      "shared-confirm",
    );
    await screenshot(page, "after-shared-confirm-desktop.png");
    await closeTopDialog(page);
  });

  test("dialog focus, escape, scroll lock and focus restoration are preserved", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);
    await page.goto("/faculty");
    const row = await rowFor(page, longFacultyName);
    const trigger = row.getByTitle("Delete faculty account");
    const triggerLabel = await trigger.getAttribute("aria-label");

    // Focus the trigger and activate it through the DOM. A Playwright mouse click on
    // the mobile project can scroll the table region into view and focus that
    // scroll container, which would make native dialog focus restoration target the
    // container instead of the trigger. Real click activation is covered by the
    // geometry tests above.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if ((await page.locator("dialog[open]").count()) > 0) break;
      await trigger.focus();
      await trigger.evaluate((button) => (button as HTMLButtonElement).click());
      await page.waitForTimeout(150);
    }
    const dialog = page.locator("dialog[open]").first();
    await expect(dialog).toBeVisible();
    expect(
      await page.evaluate(() => {
        const open = document.querySelector("dialog[open]");
        return Boolean(open && document.activeElement && open.contains(document.activeElement));
      }),
    ).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      "hidden",
    );
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe(
      "hidden",
    );
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
      triggerLabel,
    );
  });
});
