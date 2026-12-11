import fs from "node:fs";
import { DEMO, PASSWORDS, goto, launch, login, saveJson, shot } from "./lib.mjs";

const { browser, page } = await launch();
const state = JSON.parse(fs.readFileSync("docs/user-manuals/scripts/.state/faculty-class.json", "utf8"));
const classId = new URL(state.classUrl).pathname.split("/")[2];
if (!classId) throw new Error("Run 03-faculty-class.mjs first");

await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await goto(page, `/classes/${classId}/students`);
const hasStudents = (await page.locator("body").innerText()).includes(DEMO.students[0].number);
if (!hasStudents) {
  await page.locator("summary").filter({ hasText: "Import CSV or XLSX" }).first().click();
  await page.waitForTimeout(400);
  await shot(page, "faculty", "FAC-09-roster-import-upload");

  const csv = [
    '"Student Number","First Name","Last Name","Email"',
    ...DEMO.students.map((s) => `"${s.number}","${s.first}","${s.last}","${s.email}"`),
  ].join("\n");
  fs.writeFileSync("/tmp/hau-soc-demo-roster.csv", `${csv}\n`);
  await page.locator('input[type="file"]').setInputFiles("/tmp/hau-soc-demo-roster.csv");
  await page.waitForTimeout(1800);
  await page.locator("button:visible").filter({ hasText: "Inspect file" }).click();
  await page.waitForTimeout(1800);
  await shot(page, "faculty", "FAC-10-roster-import-mapping");
  await page.locator("button:visible").filter({ hasText: "Review students" }).click();
  await page.waitForTimeout(1600);
  await shot(page, "faculty", "FAC-11-roster-import-review");
  const confirm = page.locator('input[type="checkbox"]').last();
  await confirm.check({ force: true }).catch(() => {});
  await page.locator("button:visible").filter({ hasText: /Import \d+ Students/ }).click();
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);
  await shot(page, "faculty", "FAC-12-roster-import-complete");
}
await goto(page, `/classes/${classId}/students`);
await shot(page, "faculty", "FAC-13-class-roster");
saveJson("scripts/.state/faculty-roster.json", { classId });
await browser.close();
console.log("roster complete", classId);
