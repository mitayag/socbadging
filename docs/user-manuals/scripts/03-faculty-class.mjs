import { BASE, DEMO, PASSWORDS, goto, launch, login, saveJson, shot } from "./lib.mjs";

const { browser, page } = await launch();
const state = {};

await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await goto(page, "/classes");
await shot(page, "faculty", "FAC-05-my-classes");

const existing = await page.locator("body").innerText();
if (!existing.includes(DEMO.classCode)) {
  await page.locator("summary").filter({ hasText: "Create Class" }).first().click();
  await page.waitForTimeout(400);
  await page.locator('input[name="classCode"]').fill(DEMO.classCode);

  const courseSearch = page.locator('input[placeholder*="Search course code"]').first();
  await courseSearch.fill(DEMO.courseCode);
  await page.waitForTimeout(1000);
  await page
    .locator("div, li, button")
    .filter({ hasText: new RegExp(`${DEMO.courseCode}\\s*[—-]\\s*${DEMO.courseTitle}`, "i") })
    .last()
    .click({ force: true })
    .catch(async () => {
      await page.getByText(DEMO.courseTitle, { exact: false }).first().click({ force: true });
    });
  await page.waitForTimeout(700);
  if (!(await page.locator('input[name="courseId"]').inputValue())) {
    const result = page.locator("text=" + DEMO.courseCode).last();
    await result.click({ force: true }).catch(() => {});
    await page.waitForTimeout(500);
  }

  await page.locator('input[name="section"]').fill(DEMO.section);
  await page.locator('select[name="academicCalendarId"]').selectOption({ value: "calendar-semestral" });
  await page.waitForTimeout(400);
  await page.locator('select[name="academicYearId"]').selectOption({ label: DEMO.academicYear });
  await page.waitForTimeout(800);
  const termSelect = page.locator('select[name="academicTermId"]');
  const termOptions = await termSelect.locator("option").allInnerTexts();
  const termLabel = termOptions.find((t) => t.includes(DEMO.term)) ?? DEMO.term;
  await termSelect.selectOption({ label: termLabel });
  await page
    .locator('input[name="description"]')
    .fill("Section for the applied ethical hacking laboratory and skills assessment.");
  await page.waitForTimeout(300);
  await shot(page, "faculty", "FAC-06-create-class");
  await page.locator("form button").filter({ hasText: "Create Class" }).last().click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  await shot(page, "faculty", "FAC-07-class-created");
}

// Open the class roster workspace
await goto(page, "/classes");
const rosterLink = page.locator("a").filter({ hasText: "Roster" }).first();
await rosterLink.click({ force: true });
await page.waitForLoadState("networkidle").catch(() => {});
await page.waitForTimeout(1000);
state.classUrl = page.url();
await shot(page, "faculty", "FAC-08-class-roster");
const summaries = await page.locator("summary").allInnerTexts().catch(() => []);
const buttons = await page.locator("button:visible").allInnerTexts().catch(() => []);
const links = await page.locator("a:visible").evaluateAll((els) => els.map((e) => `${(e.textContent || "").trim()}=>${e.getAttribute("href")}`).filter((s) => s.length > 2));
console.log("url", page.url());
console.log("summaries", JSON.stringify(summaries));
console.log("buttons", JSON.stringify(buttons));
console.log("links", JSON.stringify(links));
saveJson("scripts/.state/faculty-class.json", state);
await browser.close();
