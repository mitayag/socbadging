import fs from "node:fs";
import { BASE, PASSWORDS, DEMO, launch, goto, shot, saveJson } from "./lib.mjs";

const { browser, page } = await launch();
const student = DEMO.students[3];
await goto(page, "/student/login");
await page.locator('input[name="email"]').fill(student.email);
await page.locator('input[name="password"]').fill(PASSWORDS.student);
await page.locator('button[type="submit"]').first().click({ force: true });
await page.waitForTimeout(2200);

await goto(page, "/student/badges");
await shot(page, "student", "STU-05-my-badges", { fullPage: true });

const badgeLink = page.locator('a[href^="/student/badges/"]').first();
const detailHref = await badgeLink.getAttribute("href");
await badgeLink.click({ force: true });
await page.waitForTimeout(1200);
await shot(page, "student", "STU-06-badge-detail", { fullPage: true });

const verifyHref = await page
  .locator('a[href^="/credentials/"]')
  .first()
  .getAttribute("href")
  .catch(() => null);

if (verifyHref) {
  const anon = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    ignoreHTTPSErrors: true,
  });
  const publicPage = await anon.newPage();
  await publicPage.goto(`${BASE}${verifyHref}`, { waitUntil: "networkidle" });
  await publicPage.waitForTimeout(800);
  await shot(publicPage, "student", "STU-07-public-verification", { fullPage: true });
  await anon.close();
}

await goto(page, "/student/notifications");
await shot(page, "student", "STU-08-notifications");
await goto(page, "/student/profile");
await shot(page, "student", "STU-09-profile");
await goto(page, "/student/help");
await shot(page, "student", "STU-10-help", { fullPage: true });

saveJson("scripts/.state/student-wallet.json", {
  detailHref,
  verifyHref,
});
await browser.close();
console.log("student wallet complete", detailHref, verifyHref);
