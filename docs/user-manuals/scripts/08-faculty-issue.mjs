import fs from "node:fs";
import { DEMO, PASSWORDS, goto, launch, login, saveJson, shot } from "./lib.mjs";

const { browser, page } = await launch();
const state = JSON.parse(fs.readFileSync("docs/user-manuals/scripts/.state/faculty-class.json", "utf8"));
const classId = new URL(state.classUrl).pathname.split("/")[2];

await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await goto(page, `/classes/${classId}/badges`);
if ((await page.locator("body").innerText()).includes("No shared badges are assigned")) {
  await page.locator("summary").filter({ hasText: "Assign an Approved Badge" }).first().click();
  await page.waitForTimeout(400);
  const form = page.locator("form").filter({ has: page.locator('select[name="versionId"]') }).first();
  await form.locator('select[name="versionId"]').selectOption({ index: 0 });
  await form.locator("button").filter({ hasText: "Assign Badge" }).click();
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1000);
}
await shot(page, "faculty", "FAC-20-shared-badge-assigned");

await goto(page, `/classes/${classId}/issued`);
const badgeSelect = page.locator('select[name="badgeTemplateId"]');
const sharedValue = await badgeSelect.evaluate((select) => {
  const options = [...select.options].filter((o) => o.value);
  return options[options.length - 1]?.value ?? "";
});
await badgeSelect.selectOption(sharedValue);
await page.getByText(/Select all filtered \(5\)/).click();
await page.waitForTimeout(500);
await shot(page, "faculty", "FAC-21-issue-select");

page.on("dialog", (dialog) => dialog.accept());
await page.locator("button").filter({ hasText: /^Issue (\d+ )?Badges$/ }).last().click({ force: true });
await page.waitForTimeout(900);
const confirm = page.locator("button").filter({ hasText: /Confirm|Issue|Yes/i }).last();
if (await confirm.count()) {
  const currentButtons = await page.locator("button:visible").allInnerTexts();
  if (currentButtons.some((t) => /Confirm|Yes/i.test(t))) {
    await confirm.click({ force: true }).catch(() => {});
  }
}
await page.waitForLoadState("networkidle").catch(() => {});
await page.waitForTimeout(1500);
await shot(page, "faculty", "FAC-22-issuance-result", { fullPage: true });

await goto(page, `/classes/${classId}/issued`);
await shot(page, "faculty", "FAC-23-issued-list");

const credentialLink = page.locator('a[href*="/issued/"]').first();
if (await credentialLink.count()) {
  await credentialLink.click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(900);
  await shot(page, "faculty", "FAC-24-issued-credential", { fullPage: true });
  saveJson("scripts/.state/faculty-issuance.json", { classId, credentialId: page.url().split("/issued/")[1]?.split(/[/?#]/)[0] });
}
await browser.close();
console.log("issuance complete");
