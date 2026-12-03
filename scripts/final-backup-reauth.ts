import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
await page.goto("http://127.0.0.1:3000/login");
await page.getByLabel("Institutional Email").fill("s8j4-admin@example.test");
await page.getByLabel("Password").fill("S8J4-Admin!2026");
await page.getByRole("button", { name: "Sign In Securely" }).click();
await page.waitForURL(/dashboard/);
await page.goto("http://127.0.0.1:3000/backups");
const row = page
  .locator("table tbody tr")
  .filter({ hasText: "VERIFIED" })
  .filter({ has: page.getByLabel("Current password for backup download") })
  .first();
await row.getByLabel("Current password for backup download").fill("S8J4-Admin!2026");
const downloadPromise = page.waitForEvent("download", { timeout: 120000 });
await row.getByRole("button", { name: "Download" }).click();
const download = await downloadPromise;
await download.saveAs("docs/evidence/stage-8j/backup/reauth-download.enc");
await page.screenshot({
  path: "docs/evidence/stage-8j/backup/reauth-download.png",
  fullPage: true,
});
await browser.close();
console.log("reauth download captured");
