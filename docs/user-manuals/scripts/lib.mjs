import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

export const BASE = process.env.DOCS_BASE_URL ?? "http://127.0.0.1:3000";
export const MAILPIT = process.env.DOCS_MAILPIT_URL ?? "http://127.0.0.1:8025";
export const ROOT = path.resolve(import.meta.dirname, "..");
function capturePassword(role) {
  const name = `DOCS_${role.toUpperCase()}_PASSWORD`;
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} to the isolated documentation account password before running capture scripts.`);
  }
  return value;
}

export const PASSWORDS = {
  admin: capturePassword("admin"),
  faculty: capturePassword("faculty"),
  student: capturePassword("student"),
  staff: capturePassword("staff"),
};

export const DEMO = {
  admin: { name: "System Administrator", email: "admin@example.edu" },
  departmentName: "Department of Cybersecurity",
  departmentCode: "CYBER",
  courseCode: "6ETHACKING",
  courseTitle: "Ethical Hacking",
  classCode: "9001",
  section: "DEMO-CYB-401",
  academicYear: "2026-2027",
  term: "1st Semester",
  badgeName: "Ethical Hacking Fundamentals",
  faculty: {
    name: "Prof. Maria Santos",
    email: "maria.santos@example.edu",
    employeeId: "SOC-FAC-001",
    title: "Assistant Professor",
  },
  staff: {
    firstName: "Ana",
    lastName: "Reyes",
    email: "ana.reyes@example.edu",
    designation: "Department Secretary",
  },
  students: [
    { number: "2026-0001", first: "Alex", last: "Rivera", email: "alex.rivera@example.edu" },
    { number: "2026-0002", first: "Bianca", last: "Cruz", email: "bianca.cruz@example.edu" },
    { number: "2026-0003", first: "Carlos", last: "Mendoza", email: "carlos.mendoza@example.edu" },
    { number: "2026-0004", first: "Diana", last: "Lim", email: "diana.lim@example.edu" },
    { number: "2026-0005", first: "Ethan", last: "Tan", email: "ethan.tan@example.edu" },
  ],
};

export async function launch({ width = 1440, height = 900 } = {}) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { browser, context, page };
}

export async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 20000 }),
    page.locator('button[type="submit"]').click(),
  ]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
}

export async function logout(page) {
  const trigger = page.locator(".user-menu-trigger");
  if (await trigger.count()) {
    await trigger.first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
    const signOut = page.locator("button, a").filter({ hasText: /sign out|log out/i }).first();
    if (await signOut.count()) {
      await signOut.click({ force: true }).catch(() => {});
      await page.waitForTimeout(800);
    }
  }
}

export async function clickText(page, text, { last = false } = {}) {
  const loc = page.locator("button, a").filter({ hasText: text });
  const target = last ? loc.last() : loc.first();
  await target.waitFor({ state: "attached" });
  await target.evaluate((el) => el.click());
  await page.waitForTimeout(500);
}

export async function shot(page, role, name, { fullPage = false } = {}) {
  const dir = path.join(ROOT, role, "screenshots", "original");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  await page.waitForTimeout(250);
  await page.screenshot({ path: file, fullPage, animations: "disabled", caret: "hide" });
  return file;
}

export async function goto(page, route) {
  await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
}

export async function mailpitMessages(query = "") {
  const res = await fetch(`${MAILPIT}/api/v1/messages?limit=100${query}`);
  if (!res.ok) throw new Error(`Mailpit ${res.status}`);
  const data = await res.json();
  return data.messages ?? [];
}

export async function mailpitMessage(id) {
  const res = await fetch(`${MAILPIT}/api/v1/message/${id}`);
  if (!res.ok) throw new Error(`Mailpit message ${res.status}`);
  return res.json();
}

export async function findEmail({ to, subject }) {
  const messages = await mailpitMessages();
  const match = messages.find(
    (m) =>
      (!to || (m.To ?? []).some((t) => t.Address?.toLowerCase() === to.toLowerCase())) &&
      (!subject || (m.Subject ?? "").includes(subject)),
  );
  if (!match) return null;
  return { summary: match, detail: await mailpitMessage(match.ID) };
}

export function extractLink(message, pattern) {
  const sources = [message?.Text, message?.HTML].filter(Boolean).join("\n");
  const decoded = sources.replace(/&amp;/g, "&").replace(/&#x2F;/g, "/");
  const re = new RegExp(pattern, "i");
  const found = decoded.match(re);
  return found ? found[0] : null;
}

export async function waitForEmail({ to, subject, timeoutMs = 60000 }) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const email = await findEmail({ to, subject });
    if (email) return email;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Email not found for ${to} / ${subject}`);
}

export function saveJson(relPath, data) {
  const file = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return file;
}
