import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import { selectAcademicPeriod } from "./class-period-helper";
import { chooseCourse } from "./course-combobox-helper";
import { expect, test } from "./test-base";

type Fixture = Record<"E2E_FACULTY_EMAIL" | "E2E_FACULTY_PASSWORD", string>;

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const suffix = `${Date.now()}`.slice(-7);
const evidenceDir = resolve(process.cwd(), "docs/evidence/stage-8/8e");

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional Email").fill(fixture.E2E_FACULTY_EMAIL);
  await page.getByLabel("Password").fill(fixture.E2E_FACULTY_PASSWORD);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
}

test("Faculty sees Direct Badge Issuance with search and multi-student selection", async ({
  page,
}, testInfo) => {
  mkdirSync(evidenceDir, { recursive: true });
  await login(page);
  await page.goto("/classes");
  const panel = page.locator("details", { hasText: "Create Class" });
  await panel.locator("summary").click();
  await chooseCourse(panel, "Associated Course", "E2E-CATALOG");
  await panel.getByLabel("Class Title").fill(`Stage 8E Direct Issuance ${suffix}`);
  await panel.getByLabel("Section").fill("A");
  await selectAcademicPeriod(panel);
  await panel.getByRole("button", { name: "Create Class" }).click();
  await expect(page.getByText("Class created successfully.")).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(suffix) }).first();
  const roster = row.getByRole("link", { name: /Roster for/ });
  const href = await roster.getAttribute("href");
  const classId = href?.split("/")[2];
  if (!classId) throw new Error("Class id was not rendered");

  await page.goto(`/classes/${classId}/issued`);
  await expect(page.getByRole("heading", { name: "Issue to Multiple Students" })).toBeVisible();
  await expect(page.getByText("Direct Badge Issuance")).toBeVisible();
  await expect(page.getByLabel("Search students")).toBeVisible();
  await expect(page.getByText("Select page (0)")).toBeVisible();
  await expect(page.getByText("Select all filtered (0)")).toBeVisible();
  await expect(
    page.getByText("Create or assign an active badge template before issuing credentials."),
  ).toBeVisible();
  await page.screenshot({
    path: resolve(evidenceDir, `direct-issuance-${testInfo.project.name}.png`),
    fullPage: true,
  });
});
