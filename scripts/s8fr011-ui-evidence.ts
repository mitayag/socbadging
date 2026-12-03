import { chromium } from "@playwright/test";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto("http://127.0.0.1:3000/login");
await page.getByLabel("Institutional Email").fill("s8j4-admin@example.test");
await page.getByLabel("Password").fill("S8J4-Admin!2026");
await page.getByRole("button", { name: "Sign In Securely" }).click();
await page.waitForURL(/dashboard/);
await page.goto("http://127.0.0.1:3000/backups");
await page.getByRole("heading", { name: "Backup & Restore" }).waitFor();
await page.getByRole("button", { name: "Create Backup Now" }).click();
await page.getByText("backup created").waitFor({ timeout: 120_000 });
await page.screenshot({ path: "docs/evidence/stage-8j/backup/backup-history.png", fullPage: true });
const row = page.locator("table tbody tr").filter({ hasText: "SUCCEEDED" }).first();
await row.getByRole("button", { name: "Verify" }).click();
await page.getByText("backup verified").waitFor({ timeout: 120_000 });
await page.screenshot({
  path: "docs/evidence/stage-8j/backup/backup-verified.png",
  fullPage: true,
});
const verifiedRow = page.locator("table tbody tr").filter({ hasText: "VERIFIED" }).first();
await verifiedRow.getByRole("button", { name: "Isolated Drill" }).click();
await page.getByText("drill passed").waitFor({ timeout: 180_000 });
await page.screenshot({
  path: "docs/evidence/stage-8j/backup/restore-drill-passed.png",
  fullPage: true,
});
const downloadPromise = page.waitForEvent("download");
await page
  .locator("table tbody tr")
  .filter({ hasText: "VERIFIED" })
  .first()
  .getByRole("link", { name: "Download" })
  .click();
const download = await downloadPromise;
await download.saveAs("docs/evidence/stage-8j/backup/downloaded-backup.enc");
await browser.close();
console.log("backup evidence captured");
