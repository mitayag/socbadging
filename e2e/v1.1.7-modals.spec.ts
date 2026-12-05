import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./test-base";

type Fixture = Record<
  | "E2E_ADMIN_EMAIL"
  | "E2E_ADMIN_PASSWORD"
  | "E2E_FACULTY_EMAIL"
  | "E2E_FACULTY_PASSWORD"
  | "E2E_CLASS_ID",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/v1.1.7");

const viewports = [
  { name: "desktop", width: 1920, height: 1080 },
  { name: "laptop", width: 1366, height: 768 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
  { name: "narrow", width: 320, height: 568 },
];

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

async function assertDialog(page: Page, name: string) {
  const viewport = page.viewportSize()!;
  const dialog = page.locator("dialog[open]").first();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-labelledby", /.+/);

  const box = await dialog.boundingBox();
  expect(box, `${name}: dialog has geometry`).not.toBeNull();
  expect(box!.x, `${name}: left edge`).toBeGreaterThanOrEqual(0);
  expect(box!.y, `${name}: top edge`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${name}: right edge`).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box!.y + box!.height, `${name}: bottom edge`).toBeLessThanOrEqual(viewport.height + 0.5);
  expect(
    Math.abs(box!.x + box!.width / 2 - viewport.width / 2),
    `${name}: horizontal center`,
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(box!.y + box!.height / 2 - viewport.height / 2),
    `${name}: vertical center`,
  ).toBeLessThanOrEqual(2);

  const metrics = await dialog.evaluate((element) => {
    const style = getComputedStyle(element);
    const backdrop = getComputedStyle(element, "::backdrop");
    return {
      modal: element.matches(":modal"),
      position: style.position,
      backdropBackground: backdrop.backgroundColor,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scrollLocked: getComputedStyle(document.documentElement).overflow,
    };
  });
  expect(metrics.modal, `${name}: native modal top layer`).toBe(true);
  expect(metrics.position, `${name}: fixed overlay position`).toBe("fixed");
  expect(metrics.backdropBackground, `${name}: backdrop painted`).not.toBe("rgba(0, 0, 0, 0)");
  expect(metrics.pageOverflow, `${name}: no page horizontal overflow`).toBeLessThanOrEqual(1);
  expect(metrics.scrollLocked, `${name}: background scroll lock`).toBe("hidden");
  return box!;
}

test.describe.serial("v1.1.7 modal positioning", () => {
  test("faculty roster dialogs stay centered across desktop, laptop, tablet and mobile", async ({
    page,
  }) => {
    mkdirSync(evidence, { recursive: true });
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto(`/classes/${fixture.E2E_CLASS_ID}/students`);
    await expect(page.getByRole("region", { name: "Bulk enrollment actions" })).toBeVisible();

    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      await page
        .getByRole("button", { name: /Resend welcome email to/ })
        .first()
        .click();
      await assertDialog(page, `resend-${viewport.name}`);
      await page.screenshot({
        path: resolve(evidence, `after-resend-${viewport.name}.png`),
        fullPage: true,
      });
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);

      await page.getByTitle("Remove from class").first().click();
      await assertDialog(page, `remove-individual-${viewport.name}`);
      if (viewport.name === "desktop" || viewport.name === "mobile") {
        await page.screenshot({
          path: resolve(evidence, `after-removal-${viewport.name}.png`),
          fullPage: true,
        });
      }
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);

      await page
        .getByRole("checkbox", { name: /Select .+/ })
        .first()
        .check();
      await page.getByRole("button", { name: "Remove Selected" }).click();
      await assertDialog(page, `remove-bulk-${viewport.name}`);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);

      await page.getByRole("button", { name: "Resend Welcome Email", exact: true }).click();
      await assertDialog(page, `resend-bulk-${viewport.name}`);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    }

    await page.goto("/classes");
    const classEdit = page.getByRole("button", { name: /^Edit / }).first();
    if ((await classEdit.count()) > 0) {
      await classEdit.click();
      await assertDialog(page, "class-edit");
      await page.screenshot({ path: resolve(evidence, "after-class-edit-desktop.png") });
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    }
  });

  test("modal focus, escape and background scroll behavior", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto(`/classes/${fixture.E2E_CLASS_ID}/students`);

    const trigger = page.getByRole("button", { name: /Resend welcome email to/ }).first();
    const triggerName = await trigger.getAttribute("aria-label");
    await trigger.focus();
    const previousFocus = await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-label"),
    );
    await trigger.click();
    const dialog = page.locator("dialog[open]").first();
    await expect(dialog).toBeVisible();
    const named = await dialog.getAttribute("aria-labelledby");
    expect(named).toBeTruthy();
    expect(await page.locator(`#${named}`).textContent()).toMatch(/Resend welcome/i);
    expect(
      await page.evaluate(() => {
        const active = document.activeElement;
        const open = document.querySelector("dialog[open]");
        return Boolean(active && open && open.contains(active));
      }),
    ).toBe(true);

    if (test.info().project.name === "mobile") {
      await page.getByRole("button", { name: "Cancel" }).first().click();
    } else {
      await page.keyboard.press("Escape");
    }
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    const restoredFocus = await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-label"),
    );
    expect([triggerName, previousFocus]).toContain(restoredFocus);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe(
      "hidden",
    );
  });

  test("administrator dialogs and long forms remain fully visible", async ({ page }) => {
    mkdirSync(evidence, { recursive: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page, fixture.E2E_ADMIN_EMAIL, fixture.E2E_ADMIN_PASSWORD);

    await page.goto("/students");
    const resetTrigger = page.getByRole("button", { name: /Reset password for/ }).first();
    if ((await resetTrigger.count()) > 0 && !(await resetTrigger.isDisabled())) {
      await resetTrigger.click();
      await assertDialog(page, "student-password-reset");
      await page.screenshot({ path: resolve(evidence, "after-student-reset-desktop.png") });
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    }

    const studentStatus = page.getByRole("button", { name: /^Suspend / }).first();
    if ((await studentStatus.count()) > 0) {
      await studentStatus.click();
      await assertDialog(page, "student-status");
      await page.screenshot({ path: resolve(evidence, "after-student-status-desktop.png") });
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    }

    await page.goto("/faculty");
    const suspend = page.getByRole("button", { name: /Suspend / }).first();
    if ((await suspend.count()) > 0) {
      await suspend.click();
      await assertDialog(page, "faculty-suspension");
      await page.screenshot({ path: resolve(evidence, "after-faculty-suspension-desktop.png") });
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    }

    await page.goto("/departments");
    const departmentName = `v1.1.7 Modal Fixture ${Date.now()}`;
    const createDepartment = page
      .locator("details")
      .filter({ hasText: "Create Department" })
      .first();
    if ((await createDepartment.count()) > 0) {
      await createDepartment.locator("summary").click();
      await createDepartment.locator('input[name="name"]').fill(departmentName);
      await createDepartment.getByRole("button", { name: "Create Department" }).click();
      await expect(page.getByText(departmentName, { exact: true }).first()).toBeVisible({
        timeout: 15_000,
      });
      const row = page.locator("tr").filter({ hasText: departmentName }).first();
      const archiveButton = row.getByRole("button", { name: "Archive" }).first();
      if ((await archiveButton.count()) > 0) {
        await archiveButton.click();
        await assertDialog(page, "shared-confirm-dialog");
        await page.screenshot({ path: resolve(evidence, "after-confirm-dialog-desktop.png") });
        await page.keyboard.press("Escape");
        await expect(page.locator("dialog[open]")).toHaveCount(0);
      }
    }

    const confirmPages = ["/catalog", "/departments", "/roles-permissions"];
    let confirmOpened = false;
    for (const path of confirmPages) {
      await page.goto(path);
      const trigger = page.getByRole("button", { name: /^(Archive|Delete)$/ }).first();
      if ((await trigger.count()) > 0) {
        await trigger.click();
        await assertDialog(page, `confirm-dialog-${path}`);
        await page.screenshot({
          path: resolve(evidence, `after-confirm-dialog-${path.replaceAll("/", "")}.png`),
        });
        await page.keyboard.press("Escape");
        await expect(page.locator("dialog[open]")).toHaveCount(0);
        confirmOpened = true;
        break;
      }
    }
    if (!confirmOpened) console.log("CONFIRM_DIALOG_UNAVAILABLE_IN_FIXTURE");

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/students");
    const narrowReset = page.getByRole("button", { name: /Reset password for/ }).first();
    if ((await narrowReset.count()) > 0 && !(await narrowReset.isDisabled())) {
      await narrowReset.click();
      await assertDialog(page, "student-password-reset-narrow");
      const scroll = await page
        .locator("dialog[open] form")
        .first()
        .evaluate((form) => ({
          overflowY: getComputedStyle(form).overflowY,
          scrollable: form.scrollHeight > form.clientHeight,
        }));
      expect(scroll.overflowY).toBe("auto");
      expect(scroll.scrollable).toBe(true);
      await page.screenshot({ path: resolve(evidence, "after-student-reset-narrow.png") });
    }
  });

  test("200% equivalent zoom keeps dialogs inside the viewport", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 540 });
    await login(page, fixture.E2E_FACULTY_EMAIL, fixture.E2E_FACULTY_PASSWORD);
    await page.goto(`/classes/${fixture.E2E_CLASS_ID}/students`);
    await page
      .getByRole("button", { name: /Resend welcome email to/ })
      .first()
      .click();
    await assertDialog(page, "resend-zoom-200");
  });
});
