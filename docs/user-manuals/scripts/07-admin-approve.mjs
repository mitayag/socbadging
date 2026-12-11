import { DEMO, PASSWORDS, goto, launch, login, shot } from "./lib.mjs";

const { browser, page } = await launch();
await login(page, DEMO.admin.email, PASSWORDS.admin);

await goto(page, "/library?scope=queue");
await shot(page, "administrator", "ADM-19-badge-approval-queue");

const review = page.locator("a, button").filter({ hasText: "Review" }).first();
if (await review.count()) {
  await review.click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(900);
}
await shot(page, "administrator", "ADM-20-badge-proposal-review", { fullPage: true });

const approve = page.locator("button").filter({ hasText: "Approve & Publish" }).first();
if (await approve.count()) {
  page.on("dialog", (dialog) => dialog.accept());
  await approve.click({ force: true });
  await page.waitForTimeout(700);
  const confirm = page.locator("button").filter({ hasText: /Approve|Publish|Confirm/i }).last();
  await confirm.click({ force: true }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
}
await shot(page, "administrator", "ADM-21-badge-approved", { fullPage: true });

await goto(page, "/library");
await shot(page, "administrator", "ADM-22-shared-badge-library");
await browser.close();
console.log("approval complete");
