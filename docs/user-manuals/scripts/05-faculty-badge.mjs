import fs from "node:fs";
import { DEMO, PASSWORDS, goto, launch, login, saveJson, shot } from "./lib.mjs";

const { browser, page } = await launch();
const state = JSON.parse(fs.readFileSync("docs/user-manuals/scripts/.state/faculty-class.json", "utf8"));
const classId = new URL(state.classUrl).pathname.split("/")[2];

await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await goto(page, `/classes/${classId}/badges`);

const existing = await page.locator("body").innerText();
if (!existing.includes(DEMO.badgeName)) {
  await page.locator("summary").filter({ hasText: "Create Badge Template" }).first().click();
  await page.waitForTimeout(600);

  const form = page.locator("form").filter({ has: page.locator('input[name="image"]') }).first();
  await form.locator('input[name="name"]').fill(DEMO.badgeName);

  const editors = page.locator('[contenteditable="true"]');
  await editors.nth(0).click();
  await page.keyboard.insertText(
    "This badge recognizes students who can plan, execute and document an authorized penetration test in a controlled laboratory environment.",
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
  const criteriaToolbar = page.locator('[role="toolbar"]').nth(1);
  await criteriaToolbar.getByRole("button", { name: "Bulleted list" }).click();
  await page.waitForTimeout(300);

  await form.locator('input[name="skills"]').fill(
    "Ethical hacking, Reconnaissance, Vulnerability assessment, Penetration testing, Technical reporting",
  );
  await form.locator('input[name="alignmentName"]').fill("SOC Cybersecurity Competency Framework");
  await form.locator('input[name="alignmentUrl"]').fill("https://example.edu/soc/competency-framework");
  await form.locator('input[name="expiresAfterDays"]').fill("365");
  await form.locator('input[name="image"]').setInputFiles("/tmp/ethical-hacking-badge.png");
  await page.waitForTimeout(500);

  await shot(page, "faculty", "FAC-14-create-badge", { fullPage: true });

  const preview = page.locator('[role="toolbar"]').nth(1).getByRole("button", { name: "Preview" });
  if (await preview.count()) {
    await preview.click();
    await page.waitForTimeout(600);
    await shot(page, "faculty", "FAC-15-badge-preview");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }

  await form.locator("button").filter({ hasText: "Create Badge" }).last().click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
}

await goto(page, `/classes/${classId}/badges`);
await shot(page, "faculty", "FAC-16-badge-list");
saveJson("scripts/.state/faculty-badge.json", { classId });
await browser.close();
console.log("badge complete");
