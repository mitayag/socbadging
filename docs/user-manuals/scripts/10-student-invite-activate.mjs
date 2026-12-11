import fs from "node:fs";
import { BASE, PASSWORDS, MAILPIT, DEMO, launch, login, shot, goto, saveJson, waitForEmail, extractLink } from "./lib.mjs";

const student = DEMO.students[3];
const { browser, page } = await launch();
await login(page, DEMO.faculty.email, PASSWORDS.faculty);
const classState = JSON.parse(fs.readFileSync("docs/user-manuals/scripts/.state/faculty-class.json", "utf8"));
const classId = new URL(classState.classUrl).pathname.split("/")[2];

await goto(page, `/classes/${classId}/students`);
const resend = page.getByRole("button", {
  name: `Resend welcome email to ${student.number} · ${student.first} ${student.last}`,
});
await resend.click({ force: true });
await page.waitForTimeout(700);
await shot(page, "faculty", "FAC-27-welcome-email-dialog", { fullPage: true });
await page.locator("button:visible").filter({ hasText: /^Queue Welcome Email$/ }).first().click({ force: true });
await page.waitForTimeout(1200);
await shot(page, "faculty", "FAC-28-welcome-email-queued", { fullPage: true });

const email = await waitForEmail({ to: student.email, subject: "Welcome to HAU SOC" });
const activationUrl = extractLink(email.detail, `https?:\\/\\/[^\\s"'<>]+\\/student\\/activate\\/[A-Za-z0-9._~-]+`);
const mailpitId = email.summary.ID;

const mailPage = await page.context().newPage();
await mailPage.goto(`${MAILPIT}/view/${mailpitId}`, { waitUntil: "networkidle" });
await mailPage.waitForTimeout(800);
await shot(mailPage, "student", "STU-01-welcome-email", { fullPage: true });
await mailPage.close();

await goto(page, new URL(activationUrl).pathname);
await shot(page, "student", "STU-02-set-password");
await page.locator('input[name="password"]').fill(PASSWORDS.student);
const confirm = page.locator('input[name="confirmPassword"]');
if (await confirm.count()) await confirm.fill(PASSWORDS.student);
await page.locator('button[type="submit"]').first().click({ force: true });
await page.waitForTimeout(2200);
await shot(page, "student", "STU-03-activation-success");

await goto(page, "/student/login");
await page.locator('input[name="email"]').fill(student.email);
await page.locator('input[name="password"]').fill(PASSWORDS.student);
await page.locator('button[type="submit"]').first().click({ force: true });
await page.waitForTimeout(2500);
await shot(page, "student", "STU-04-dashboard");

saveJson("scripts/.state/student-activation.json", {
  student,
  activationUrl,
  mailpitId,
  afterLoginUrl: page.url(),
});
await browser.close();
console.log("student activation complete", activationUrl);
