import fs from "node:fs";
import path from "node:path";
import {
  BASE,
  DEMO,
  MAILPIT,
  PASSWORDS,
  ROOT,
  clickText,
  extractLink,
  findEmail,
  goto,
  launch,
  login,
  saveJson,
  shot,
  waitForEmail,
} from "./lib.mjs";

const { browser, page } = await launch();
const state = {};

// Capture the activation email in Mailpit
const email = await waitForEmail({
  to: DEMO.faculty.email,
  subject: "Faculty Account Activation",
});
await page.goto(`${MAILPIT}/#/search?query=to%3A${encodeURIComponent(DEMO.faculty.email)}`, {
  waitUntil: "networkidle",
});
await page.waitForTimeout(1200);
await shot(page, "faculty", "FAC-01-activation-email");

const link = extractLink(email.detail, "https?://[^\"\\s<>]+/faculty/activate/[^\"\\s<>]+");
if (!link) throw new Error("Faculty activation link missing");
state.activationUrl = link;

// Activate the account
await page.goto(link, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
await shot(page, "faculty", "FAC-02-set-password");
const passwordFields = page.locator('input[type="password"]');
await passwordFields.nth(0).fill(PASSWORDS.faculty);
if ((await passwordFields.count()) > 1) await passwordFields.nth(1).fill(PASSWORDS.faculty);
await clickText(page, "Activate Account");
await page.waitForLoadState("networkidle").catch(() => {});
await page.waitForTimeout(1500);
await shot(page, "faculty", "FAC-03-activation-success");

// Log in as faculty
await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await shot(page, "faculty", "FAC-04-dashboard");
console.log("dashboard", page.url());

// Inspect classes page
await goto(page, "/classes");
await shot(page, "faculty", "FAC-05-my-classes");
const summaries = await page.locator("summary").allInnerTexts().catch(() => []);
const buttons = await page.locator("button:visible").allInnerTexts().catch(() => []);
console.log("summaries", JSON.stringify(summaries));
console.log("buttons", JSON.stringify(buttons));
const inputs = await page.locator("input,select,textarea").evaluateAll((els) =>
  els.map((e) => ({
    t: e.tagName,
    n: e.getAttribute("name"),
    ty: e.getAttribute("type"),
    ph: e.getAttribute("placeholder"),
    lab: (e.closest("label")?.textContent ?? "").trim().slice(0, 40),
    vis: !!(e.offsetWidth || e.offsetHeight),
  })),
);
console.log("inputs", JSON.stringify(inputs, null, 1));

saveJson("scripts/.state/faculty-activation.json", state);
await browser.close();
