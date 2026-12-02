import { randomUUID } from "node:crypto";

import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { hash } from "argon2";
import { chromium } from "@playwright/test";

const url = new URL(process.env.DATABASE_URL!);
const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
  }),
});
const email = "s8j4-admin@example.test";
const password = "S8J4-Admin!2026";
const facultyId = "cmvwbguoc000c01lc2b75jjat";
const classId = "cmvxjrpq1000901mptb6uj4ri";

async function main() {
  const passwordHash = await hash(password, { type: 2 });
  const admin = await prisma.user.upsert({
    where: { normalizedEmail: email },
    create: {
      name: "S8J4 Review Admin",
      email,
      normalizedEmail: email,
      passwordHash,
      role: "ADMIN",
      status: "ACTIVE",
    },
    update: { passwordHash, role: "ADMIN", status: "ACTIVE" },
  });
  const course = await prisma.course.upsert({
    where: { normalizedCode: "s8j4-reminder" },
    create: {
      code: "S8J4-REMINDER",
      normalizedCode: "s8j4-reminder",
      title: "S8J4 Reminder Course",
      description: "Synthetic reminder screenshot course",
    },
    update: {},
  });
  await prisma.class.update({ where: { id: classId }, data: { courseId: course.id } });
  const definition = await prisma.badgeDefinition.create({
    data: {
      id: randomUUID(),
      courseId: course.id,
      name: "S8J4 Reminder Badge",
      createdByUserId: facultyId,
      status: "APPROVED",
    },
  });
  const version = await prisma.badgeDefinitionVersion.create({
    data: {
      id: randomUUID(),
      badgeDefinitionId: definition.id,
      version: 1,
      name: definition.name,
      description: "Synthetic reminder badge",
      competencies: "Reminder",
      assessmentCriteria: "Reminder criteria",
      gradingPeriod: "Prelim",
      issuingInstitution: "S8J4 Synthetic",
      imagePath: "badges/s8j4-reminder.png",
      criteria: "Reminder criteria",
      status: "APPROVED",
      createdByUserId: facultyId,
      approvedByUserId: admin.id,
      approvedAt: new Date(),
    },
  });
  const template = await prisma.badgeTemplate.create({
    data: {
      id: randomUUID(),
      classId,
      ownerUserId: facultyId,
      name: definition.name,
      description: "Synthetic reminder badge",
      criteria: "Reminder criteria",
      imagePath: "badges/s8j4-reminder.png",
      status: "ACTIVE",
    },
  });
  await prisma.classBadgeAssignment.upsert({
    where: { classId_badgeDefinitionId: { classId, badgeDefinitionId: definition.id } },
    create: {
      id: randomUUID(),
      classId,
      badgeDefinitionId: definition.id,
      badgeDefinitionVersionId: version.id,
      badgeTemplateId: template.id,
      assignedByUserId: admin.id,
      status: "ACTIVE",
    },
    update: { status: "ACTIVE", badgeTemplateId: template.id },
  });
  await prisma.requiredBadgeMapping.create({
    data: {
      id: randomUUID(),
      courseId: course.id,
      term: "1ST SEMESTER",
      gradingPeriod: "Prelim",
      badgeDefinitionId: definition.id,
      deadlineAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdByUserId: admin.id,
    },
  });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto("http://127.0.0.1:3000/login");
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In Securely" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.goto("http://127.0.0.1:3000/monitoring");
  await page
    .getByRole("checkbox", { name: /Remind/ })
    .first()
    .check();
  await page.getByRole("button", { name: "Review Reminder for Selected" }).click();
  await page.getByRole("heading", { name: "Review Badge Issuance Reminders" }).waitFor();
  await page.screenshot({
    path: "docs/evidence/stage-8j/reminders/reminder-review-desktop.png",
    fullPage: true,
  });
  await browser.close();
  console.log("seeded and screenshot captured");
}
main().finally(() => prisma.$disconnect());
