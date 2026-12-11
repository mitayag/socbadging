import fs from "node:fs";
import { DEMO, PASSWORDS, goto, launch, login, saveJson, shot } from "./lib.mjs";

const { browser, page } = await launch();
await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await goto(page, "/library");

const definitionName = DEMO.badgeName;
const bodyText = await page.locator("body").innerText();

if (!bodyText.includes(definitionName)) {
  await page.locator("summary").filter({ hasText: "Propose a Badge" }).first().click();
  await page.waitForTimeout(600);
  const form = page.locator("form").filter({ has: page.locator('input[name="validityDays"]') }).first();

  const courseSearch = form.locator('input[placeholder*="Search course code"]').first();
  await courseSearch.fill(DEMO.courseCode);
  await page.waitForTimeout(1000);
  await page.getByText(new RegExp(`${DEMO.courseCode}\\s*[—-]\\s*${DEMO.courseTitle}`)).last().click({ force: true });
  await page.waitForTimeout(600);
  if (!(await form.locator('input[name="courseId"]').inputValue())) {
    await page.locator("text=" + DEMO.courseCode).last().click({ force: true });
    await page.waitForTimeout(500);
  }

  await form.locator('input[name="name"]').fill(definitionName);
  const editors = form.locator('[contenteditable="true"]');
  await editors.nth(0).click();
  await page.keyboard.insertText(
    "This shared badge recognizes students who can plan, execute and document an authorized penetration test in a controlled laboratory environment.",
  );
  await editors.nth(1).click();
  const items = [
    "Explain the phases of an ethical hacking engagement.",
    "Perform reconnaissance and enumeration in the laboratory.",
    "Exploit a controlled target and capture evidence.",
    "Document findings and recommend remediation.",
  ];
  for (const [i, item] of items.entries()) {
    await page.keyboard.insertText(item);
    if (i < items.length - 1) await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Meta+a");
  const toolbars = form.locator('[role="toolbar"]');
  await toolbars.nth(1).getByRole("button", { name: "Bulleted list" }).click();
  await page.waitForTimeout(300);

  await form.locator('input[name="skills"]').fill(
    "Ethical hacking, Reconnaissance, Vulnerability assessment, Penetration testing, Technical reporting",
  );
  await form.locator('input[name="alignmentName"]').fill("SOC Cybersecurity Competency Framework");
  await form.locator('input[name="alignmentUrl"]').fill("https://example.edu/soc/competency-framework");
  await form.locator('input[name="validityDays"]').fill("365");
  await form.locator('input[name="image"]').setInputFiles("/tmp/ethical-hacking-badge.png");
  await page.waitForTimeout(500);

  await shot(page, "faculty", "FAC-17-propose-badge", { fullPage: true });
  await form.locator("button").filter({ hasText: "Create Proposal" }).last().click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
}

const definitionLink = page.locator("a").filter({ hasText: definitionName }).first();
if (await definitionLink.count()) {
  await definitionLink.click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1000);
}
const definitionId = page.url().split("/library/")[1]?.split(/[/?#]/)[0];
await shot(page, "faculty", "FAC-18-proposal-detail");

// Submit for approval if the proposal is still a draft
const submit = page.locator("button, a").filter({ hasText: /Submit for Approval|Submit Proposal/i }).first();
if (await submit.count()) {
  await submit.evaluate((el) => el.click());
  await page.waitForTimeout(700);
  const confirm = page.locator("button").filter({ hasText: /Submit|Confirm/i }).last();
  await confirm.click({ force: true }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1000);
}
await shot(page, "faculty", "FAC-19-proposal-pending");
saveJson("scripts/.state/faculty-proposal.json", { definitionId, definitionName });
await browser.close();
console.log("proposal complete", definitionId);
