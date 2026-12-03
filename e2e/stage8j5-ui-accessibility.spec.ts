import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";

import { expect, test } from "./test-base";

test.setTimeout(600_000);

type Fixture = Record<string, string>;
const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), ".playwright-e2e-fixture.json"), "utf8"),
) as Fixture;
const evidenceDir = resolve(process.cwd(), "docs/evidence/stage-8j/ui-audit");
const axeDir = resolve(process.cwd(), "docs/evidence/stage-8j/accessibility");
mkdirSync(evidenceDir, { recursive: true });
mkdirSync(axeDir, { recursive: true });
const widths = [2560, 1920, 1440, 1366, 1280, 1024, 768, 390] as const;
const coverage: Array<Record<string, unknown>> = [];
const axeResults: Array<Record<string, unknown>> = [];
const overflow: Array<Record<string, unknown>> = [];

async function login(page: Page, email: string, password: string, student = false) {
  await page.goto(student ? "/student/login" : "/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page
    .getByRole("button", {
      name: student ? "Sign In to Student Portal" : "Sign In Securely",
    })
    .click();
  await expect(page).toHaveURL(student ? /\/student$/ : /\/dashboard$/, { timeout: 20_000 });
}

async function audit(page: Page, role: string, path: string, name: string) {
  await page.goto(path, { waitUntil: "networkidle" });
  const status = page.url().includes("/login") ? "redirected" : "inspected";
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const violations = axe.violations.map((item) => ({
    id: item.id,
    impact: item.impact,
    help: item.help,
    nodes: item.nodes.length,
    targets: item.nodes.slice(0, 5).map((node) => node.target),
  }));
  axeResults.push({ role, path, status, violations });
  await page.screenshot({
    path: resolve(evidenceDir, `${name}.png`),
    fullPage: true,
  });
  for (const width of widths) {
    await page.setViewportSize({ width, height: width <= 390 ? 844 : 1000 });
    await page.waitForTimeout(80);
    const hasOverflow = await page.evaluate(() => {
      const start = window.scrollX;
      window.scrollTo(99999, window.scrollY);
      const moved = window.scrollX > start + 1;
      window.scrollTo(start, window.scrollY);
      return moved;
    });
    const offenders = hasOverflow
      ? await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>("body *"))
            .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
            .filter((element) => !element.closest(".data-table-scroll"))
            .slice(0, 12)
            .map((element) => ({
              tag: element.tagName,
              className: element.className.toString().slice(0, 160),
              right: Math.round(element.getBoundingClientRect().right),
              width: Math.round(element.getBoundingClientRect().width),
            })),
        )
      : [];
    const metrics = hasOverflow
      ? await page.evaluate(() => {
          const scroll = document.querySelector<HTMLElement>(".data-table-scroll");
          const table = document.querySelector<HTMLTableElement>(".data-table");
          return {
            docScrollWidth: document.documentElement.scrollWidth,
            viewport: window.innerWidth,
            scrollWidth: scroll?.getBoundingClientRect().width ?? null,
            scrollOverflowX: scroll ? getComputedStyle(scroll).overflowX : null,
            scrollContain: scroll ? getComputedStyle(scroll).contain : null,
            tableWidth: table?.getBoundingClientRect().width ?? null,
            mainWidth: document.querySelector("main")?.getBoundingClientRect().width ?? null,
          };
        })
      : null;
    overflow.push({ role, path, width, hasOverflow, offenders, metrics });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  coverage.push({ role, path, status, axeViolationTypes: violations.length });
}

async function contextFor(browser: Browser) {
  return browser.newContext({ viewport: { width: 1440, height: 900 } });
}

test("administrator route, responsive and accessibility audit", async ({ browser }) => {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await login(page, fixture.E2E_ADMIN_EMAIL!, fixture.E2E_ADMIN_PASSWORD!);
  const classId = fixture.E2E_CLASS_ID!;
  const pages = [
    ["/dashboard", "admin-dashboard"],
    ["/faculty", "admin-faculty"],
    ["/roles-permissions", "admin-roles"],
    ["/departments", "admin-departments"],
    ["/students", "admin-students"],
    ["/classes", "admin-classes"],
    [`/classes/${classId}/students`, "admin-class-roster"],
    [`/classes/${classId}/badges`, "admin-class-badges"],
    [`/classes/${classId}/issued`, "admin-class-issued"],
    [`/classes/${classId}/settings`, "admin-class-settings"],
    ["/catalog", "admin-catalog"],
    ["/library", "admin-library"],
    ["/issued", "admin-issued"],
    ["/monitoring", "admin-monitoring"],
    ["/backups", "admin-backups"],
    ["/notifications", "admin-notifications"],
    ["/audit-logs", "admin-audit"],
    ["/settings", "admin-settings"],
    ["/account", "admin-account"],
    [`/issued/${fixture.E2E_SIGNED_ORIGINAL_ISSUANCE_ID}`, "admin-credential-detail"],
  ];
  const facultyLink = page.locator('a[href*="/delegation"]').first();
  await page.goto("/faculty");
  if (await facultyLink.count()) {
    const href = await facultyLink.getAttribute("href");
    if (href) pages.push([href, "admin-delegation"]);
  }
  const suspensionLink = page.locator('a[href*="/suspension"]').first();
  if (await suspensionLink.count()) {
    const href = await suspensionLink.getAttribute("href");
    if (href) pages.push([href, "admin-faculty-suspension"]);
  }
  for (const [path, name] of pages) await audit(page, "admin", path!, name!);
  await context.close();
});

test("faculty route, responsive and accessibility audit", async ({ browser }) => {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await login(page, fixture.E2E_FACULTY_EMAIL!, fixture.E2E_FACULTY_PASSWORD!);
  const classId = fixture.E2E_CLASS_ID!;
  const pages = [
    ["/dashboard", "faculty-dashboard"],
    ["/classes", "faculty-classes"],
    [`/classes/${classId}/students`, "faculty-class-roster"],
    [`/classes/${classId}/badges`, "faculty-class-badges"],
    [`/classes/${classId}/issued`, "faculty-class-issued"],
    [`/classes/${classId}/settings`, "faculty-class-settings"],
    ["/library", "faculty-library"],
    ["/issued", "faculty-issued"],
    ["/monitoring", "faculty-monitoring"],
    ["/profile", "faculty-profile"],
    ["/account", "faculty-account"],
  ];
  for (const [path, name] of pages) await audit(page, "faculty", path!, name!);
  await context.close();
});

test("student route, responsive and accessibility audit", async ({ browser }) => {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await login(page, fixture.E2E_STUDENT_EMAIL!, fixture.E2E_STUDENT_PASSWORD!, true);
  const pages = [
    ["/student", "student-dashboard"],
    ["/student/badges", "student-badges"],
    [`/student/badges/${fixture.E2E_SIGNED_ORIGINAL_ISSUANCE_ID}`, "student-badge-detail"],
    ["/student/notifications", "student-notifications"],
    ["/student/profile", "student-profile"],
    ["/student/help", "student-help"],
  ];
  for (const [path, name] of pages) await audit(page, "student", path!, name!);
  await context.close();
});

test("public routes and accessibility audit", async ({ browser }) => {
  const context = await contextFor(browser);
  const page = await context.newPage();
  const pages = [
    ["/login", "public-staff-login"],
    ["/student/login", "public-student-login"],
    [`/credentials/${fixture.E2E_ACTIVE_PUBLIC_ID}`, "public-credential-active"],
    [`/credentials/${fixture.E2E_EXPIRED_PUBLIC_ID}`, "public-credential-expired"],
    [`/credentials/${fixture.E2E_REVOKED_PUBLIC_ID}`, "public-credential-revoked"],
    ["/credentials/not-a-valid-public-id", "public-credential-invalid"],
    ["/faculty/activate/invalid-token", "public-faculty-activation"],
  ];
  for (const [path, name] of pages) await audit(page, "public", path!, name!);
  await context.close();
});

test.afterAll(() => {
  writeFileSync(
    resolve(evidenceDir, "route-coverage.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), coverage }, null, 2),
  );
  writeFileSync(
    resolve(evidenceDir, "overflow-results.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), overflow }, null, 2),
  );
  writeFileSync(
    resolve(axeDir, "axe-results.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), axeResults }, null, 2),
  );
});
