import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "./test-base";

type Fixture = Record<
  "E2E_ADMIN_EMAIL" | "E2E_ADMIN_PASSWORD" | "E2E_STUDENT_EMAIL" | "E2E_STUDENT_PASSWORD",
  string
>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidenceDir = resolve(process.cwd(), "docs/evidence/stage-8/8f");

test.describe("Stage 8 separate student login portal", () => {
  test("students use the maroon portal while staff use the blue portal", async ({
    page,
  }, testInfo) => {
    mkdirSync(evidenceDir, { recursive: true });
    await page.goto("/student/login");
    await expect(page.locator(".student-auth-page")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Welcome, Student" })).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, `student-login-${testInfo.project.name}.png`),
      fullPage: true,
    });
    await page.getByLabel("Institutional Email").fill(fixture.E2E_STUDENT_EMAIL);
    await page.getByLabel("Password").fill(fixture.E2E_STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Sign In to Student Portal" }).click();
    await expect(page).toHaveURL(/\/student$/, { timeout: 20_000 });

    await page.goto("/login");
    await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
    await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign In Securely" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  });

  test("server rejects each account type at the wrong portal", async ({ page }) => {
    await page.goto("/student/login");
    await page.getByLabel("Institutional Email").fill(fixture.E2E_ADMIN_EMAIL);
    await page.getByLabel("Password").fill(fixture.E2E_ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign In to Student Portal" }).click();
    await expect(page.locator(".auth-error")).toContainText("Invalid email or password");
    await expect(page).toHaveURL(/\/student\/login$/);

    await page.goto("/login");
    await page.getByLabel("Institutional Email").fill(fixture.E2E_STUDENT_EMAIL);
    await page.getByLabel("Password").fill(fixture.E2E_STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Sign In Securely" }).click();
    await expect(page.locator(".auth-error")).toContainText("Invalid email or password");
    await expect(page).toHaveURL(/\/login$/);
  });
});
