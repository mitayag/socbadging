import { PASSWORDS, goto, launch, login, saveJson, shot } from "./lib.mjs";

const { browser, page } = await launch();
await login(page, "maria.santos@example.edu", PASSWORDS.faculty);
const issuanceId = "cmxifu32s005pfcvd8nuefkpe";
await goto(page, `/issued/${issuanceId}`);
await shot(page, "faculty", "FAC-24-credential-detail", { fullPage: true });

const reason = page.locator('textarea[name="reason"]');
if (await reason.count()) {
  await reason.fill("Demonstration revocation for the user manual: the credential was superseded by a corrected laboratory assessment.");
  await page.getByText("I understand this revocation cannot be undone").click();
  await page.waitForTimeout(400);
  await shot(page, "faculty", "FAC-25-revoke-confirm", { fullPage: true });

  page.on("dialog", (dialog) => dialog.accept());
  const revoke = page.locator("button").filter({ hasText: /^Revoke Credential$/ }).last();
  if (await revoke.count() && !(await revoke.isDisabled())) {
    await revoke.click({ force: true });
    await page.waitForTimeout(700);
    const confirm = page.locator("button").filter({ hasText: /Confirm|Yes/i }).last();
    if ((await page.locator("button:visible").allInnerTexts()).some((t) => /Confirm|Yes/i.test(t))) {
      await confirm.click({ force: true }).catch(() => {});
    }
    await page.waitForTimeout(1800);
  }
}
await goto(page, `/issued/${issuanceId}`);
await shot(page, "faculty", "FAC-26-credential-revoked", { fullPage: true });
saveJson("scripts/.state/faculty-revocation.json", { issuanceId });
await browser.close();
console.log("revocation complete");
