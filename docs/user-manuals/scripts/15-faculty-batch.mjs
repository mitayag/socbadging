import { PASSWORDS, DEMO, launch, login, goto, shot, saveJson } from "./lib.mjs";

const { browser, page } = await launch();
await login(page, DEMO.faculty.email, PASSWORDS.faculty);
const classId = "cmxif1gb6002efcvdqcp6j46e";
await goto(page, `/classes/${classId}/issued`);

const section = page.locator("section.batch-panel");
const badgeSelect = section.locator("select").first();
const secureValue = await badgeSelect.evaluate((select) => {
  const option = [...select.options].find((o) => o.textContent.trim() === "Secure Coding Practices");
  return option?.value ?? "";
});
await badgeSelect.selectOption(secureValue);
await section.locator('input[type="file"]').setInputFiles("/tmp/batch-issue.csv");
await section.locator("button").filter({ hasText: "Inspect File" }).click({ force: true });
await page.waitForTimeout(2800);

const numberColumn = section.locator("label").filter({ hasText: "Student Number Column" }).locator("select");
const emailColumn = section.locator("label").filter({ hasText: "Email Column" }).locator("select");
await numberColumn.selectOption("0");
await emailColumn.selectOption("3");
await section.locator("button").filter({ hasText: "Validate Preview" }).click({ force: true });
await page.waitForTimeout(3500);

await shot(page, "faculty", "FAC-33-batch-validation-preview", { fullPage: true });

const confirm = section.locator("label").filter({ hasText: "Issue Only 3 Ready Credentials" });
await confirm.click({ force: true });
await page.waitForTimeout(400);
page.on("dialog", (dialog) => dialog.accept());
await section.locator("button").filter({ hasText: /^Issue 3 Credentials$/ }).click({ force: true });
await page.waitForTimeout(4000);
await shot(page, "faculty", "FAC-34-batch-issuance-result", { fullPage: true });

saveJson("scripts/.state/faculty-batch.json", { classId, secureBadgeTemplateId: secureValue });
await browser.close();
console.log("batch issuance complete");
