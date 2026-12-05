import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./test-base";

type Fixture = Record<"E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD" | "E2E_CLASS_ID", string>;
const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidence = resolve(process.cwd(), "docs/evidence/v1.1.8");
const suffix = `${Date.now()}`.slice(-8);
const studentNumber = `V118-${suffix}`;
const email = `v118-${suffix}@example.test`;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_FACULTY_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_FACULTY_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  await page.goto(`/classes/${fixture.E2E_CLASS_ID}/students`);
  await expect(page.getByRole("region", { name: "Bulk enrollment actions" })).toBeVisible();
}

function row(page: Page) {
  return page.locator(".roster-table tbody tr").filter({ hasText: studentNumber });
}

async function addStudent(page: Page) {
  const panel = page.locator("details").filter({ hasText: "Add One Student" }).first();
  await panel.locator("summary").click();
  await panel.locator('input[name="studentNumber"]').fill(studentNumber);
  await panel.locator('input[name="firstName"]').fill("Reenroll");
  await panel.locator('input[name="lastName"]').fill("Candidate");
  await panel.locator('input[name="email"]').fill(email);
  await panel.getByRole("button", { name: "Add Student" }).click();
  await expect(page.getByText("Roster student added successfully.")).toBeVisible({
    timeout: 15_000,
  });
}

test.describe.serial("v1.1.8 active roster removal and re-enrollment", () => {
  test("removes from the active roster and re-enrolls through the normal add workflow", async ({
    page,
  }) => {
    mkdirSync(evidence, { recursive: true });
    await login(page);
    const project = test.info().project.name;
    await addStudent(page);
    await expect(row(page)).toHaveCount(1);
    await page.screenshot({ path: resolve(evidence, `before-removal-${project}.png`) });

    await expect(page.getByLabel("Enrollment status")).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Enrollment Status" })).toHaveCount(0);

    await row(page).getByTitle("Remove from class").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const viewport = page.viewportSize()!;
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);
    expect(Math.abs(box!.x + box!.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
    expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(2);
    await dialog.getByRole("button", { name: "Remove from Class" }).click();
    await expect(page.getByText("Roster student removed successfully.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(row(page)).toHaveCount(0);
    await page.screenshot({ path: resolve(evidence, `after-removal-${project}.png`) });

    await addStudent(page);
    await expect(row(page)).toHaveCount(1);
    await expect(row(page).getByText("Candidate, Reenroll")).toBeVisible();
    await page.screenshot({ path: resolve(evidence, `after-reenrollment-${project}.png`) });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
