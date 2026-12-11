import fs from "node:fs";
import path from "node:path";
import {
  BASE,
  DEMO,
  PASSWORDS,
  ROOT,
  clickText,
  goto,
  launch,
  login,
  saveJson,
  shot,
} from "./lib.mjs";

const record = { generatedAt: new Date().toISOString(), appUrl: BASE, baseVersion: "v1.2.4", steps: [] };
function log(step, detail = {}) {
  record.steps.push({ step, at: new Date().toISOString(), ...detail });
  console.log(step, detail.message ?? "");
}

const { browser, page } = await launch();

async function openPanel(title) {
  const summary = page.locator("summary").filter({ hasText: title }).first();
  await summary.waitFor({ state: "visible" });
  await summary.click();
  await page.waitForTimeout(400);
}

async function submitOpenForm(fieldName) {
  const form = page.locator("form").filter({ has: page.locator(`[name="${fieldName}"]`) }).first();
  const button = form.locator("button.form-submit, button.primary-button").last();
  await button.scrollIntoViewIfNeeded().catch(() => {});
  await button.click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(900);
}

async function checkPermission(labelText) {
  const label = page.locator("label").filter({ hasText: labelText }).first();
  const box = label.locator('input[type="checkbox"]').first();
  if (!(await box.isChecked())) await box.check({ force: true });
}

// 00 Login screen
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await shot(page, "administrator", "ADM-01-login");
log("login-screen");

// 01 Dashboard
await login(page, "admin@example.edu", PASSWORDS.admin);
await shot(page, "administrator", "ADM-02-dashboard");
log("dashboard");

// 02 Departments
await goto(page, "/departments");
await shot(page, "administrator", "ADM-03-departments");
if (!(await page.locator("body").innerText()).includes(DEMO.departmentName)) {
await openPanel("Create Department");
await page.locator('input[name="name"]').fill(DEMO.departmentName);
await page.locator('input[name="code"]').fill(DEMO.departmentCode);
await page
  .locator('textarea[name="description"]')
  .fill("Academic department responsible for cybersecurity programs and laboratories.");
await shot(page, "administrator", "ADM-04-create-department");
await submitOpenForm("name");
}
await shot(page, "administrator", "ADM-05-departments-created");
log("department-created");

// 03 Academic years & terms
await goto(page, "/academic-years");
await shot(page, "administrator", "ADM-06-academic-years");
await goto(page, "/academic-terms");
await shot(page, "administrator", "ADM-07-academic-terms");
log("academic-calendar");

// 04 Course catalog
await goto(page, "/catalog");
await shot(page, "administrator", "ADM-08-course-catalog");
if (!(await page.locator("body").innerText()).includes(DEMO.courseCode)) {
await openPanel("Create Course");
await page.locator('input[name="code"]').fill(DEMO.courseCode);
await page.locator('input[name="title"]').fill(DEMO.courseTitle);
await page
  .locator('input[name="description"]')
  .fill("Applied offensive and defensive security techniques in controlled laboratory environments.");
await page
  .locator('input[name="programs"]')
  .fill("BS Information Technology, BS Computer Science");
await shot(page, "administrator", "ADM-09-create-course");
await submitOpenForm("code");
}
await shot(page, "administrator", "ADM-10-course-catalog-created");
log("course-created");

// 05 Custom role
await goto(page, "/roles-permissions");
if (!(await page.locator("body").innerText()).includes("Course Catalog Encoder")) {
await openPanel("Create Custom Role");
const roleForm = page.locator("form").filter({ has: page.locator('input[name="slug"]') }).first();
await roleForm.locator('input[name="name"]').fill("Course Catalog Encoder");
await roleForm.locator('input[name="slug"]').fill("course-catalog-encoder");
await roleForm
  .locator('input[name="description"]')
  .fill("View, add and edit centralized course catalog records for the School of Computing.");
for (const label of ["View course catalog", "Add courses", "Edit courses"]) {
  await roleForm.locator("label").filter({ hasText: label }).first().locator('input[type="checkbox"]').check({ force: true });
}
await shot(page, "administrator", "ADM-11-create-role");
await roleForm.locator("button.form-submit, button.primary-button").last().click({ force: true });
await page.waitForLoadState("networkidle").catch(() => {});
await page.waitForTimeout(900);
}
await shot(page, "administrator", "ADM-12-roles-permissions");
log("role-created");

// 06 Faculty account
await goto(page, "/faculty");
if (!(await page.locator("body").innerText()).includes(DEMO.faculty.email)) {
await openPanel("Create Faculty");
await page.locator('input[name="name"]').fill(DEMO.faculty.name);
await page.locator('input[name="email"]').fill(DEMO.faculty.email);
await page.locator('input[name="employeeId"]').fill(DEMO.faculty.employeeId);
await page.locator('select[name="departmentId"]').selectOption({ label: DEMO.departmentName });
await page.locator('input[name="title"]').fill(DEMO.faculty.title);
await shot(page, "administrator", "ADM-13-create-faculty");
await submitOpenForm("employeeId");
}
await shot(page, "administrator", "ADM-14-faculty-list");
log("faculty-created");

// 07 Staff account with delegated role and school scope
await goto(page, "/staff");
if (!(await page.locator("body").innerText()).includes(DEMO.staff.email)) {
await openPanel("Add Staff Account");
await page.locator('input[name="firstName"]').fill(DEMO.staff.firstName);
await page.locator('input[name="lastName"]').fill(DEMO.staff.lastName);
await page.locator('input[name="email"]').fill(DEMO.staff.email);
await page.locator('input[name="designation"]').fill(DEMO.staff.designation);
await page.locator('select[name="departmentId"]').selectOption({ label: DEMO.departmentName });
await page
  .locator("label")
  .filter({ hasText: "Course Catalog Encoder" })
  .first()
  .locator('input[type="checkbox"]')
  .check({ force: true });
await page.locator('select[name="scope"]').selectOption({ label: "School-wide" });
await shot(page, "administrator", "ADM-15-create-staff");
await submitOpenForm("designation");
}
await shot(page, "administrator", "ADM-16-staff-list");
log("staff-created");

// 08 Demo students
await goto(page, "/students");
for (const [index, student] of DEMO.students.entries()) {
  if ((await page.locator("body").innerText()).includes(student.email)) continue;
  let studentForm = page.locator("form").filter({ has: page.locator('input[name="sendInvitation"]') }).first();
  if (!(await studentForm.isVisible().catch(() => false))) await openPanel("Add Student");
  studentForm = page.locator("form").filter({ has: page.locator('input[name="sendInvitation"]') }).first();
  await studentForm.locator('input[name="studentNumber"]').fill(student.number);
  await studentForm.locator('input[name="firstName"]').fill(student.first);
  await studentForm.locator('input[name="lastName"]').fill(student.last);
  await studentForm.locator('input[name="email"]').fill(student.email);
  const invite = studentForm.locator('input[name="sendInvitation"]');
  if (await invite.isChecked()) await invite.uncheck({ force: true });
  if (index === 0) await shot(page, "administrator", "ADM-17-create-student");
  await studentForm.locator("button.form-submit, button.primary-button").last().click({ force: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(800);
}
await shot(page, "administrator", "ADM-18-students-list");
log("students-created", { count: DEMO.students.length });

// 09 Review the shared operational modules
await goto(page, "/notifications");
await shot(page, "administrator", "ADM-23-notifications");
await goto(page, "/audit-logs");
await shot(page, "administrator", "ADM-24-audit-logs");
await goto(page, "/backups");
await shot(page, "administrator", "ADM-25-backups");
await goto(page, "/settings");
await shot(page, "administrator", "ADM-26-issuer-settings");
await goto(page, "/account");
await shot(page, "administrator", "ADM-27-account");

saveJson("scripts/.state/admin-setup.json", {
  ...record,
  demo: DEMO,
  departmentName: DEMO.departmentName,
  courseCode: DEMO.courseCode,
});
await browser.close();
console.log("admin setup complete");
