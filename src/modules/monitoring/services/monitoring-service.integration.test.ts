import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { getMonitoringReport } from "./monitoring-service";
import {
  previewMonitoringReminders,
  queueMonitoringReminders,
} from "./monitoring-reminder-service";
import { processMonitoringReminders } from "./monitoring-reminder-worker";

const suffix = randomUUID().slice(0, 8);
let admin: Actor;
let faculty: Actor;
let courseId = "";
let classId = "";
let badgeDefinitionId = "";
let otherBadgeId = "";
const studentIds: string[] = [];
const userIds: string[] = [];

async function user(label: string, role: "ADMIN" | "FACULTY") {
  const id = `s8g-${label}-${suffix}`;
  await prisma.user.create({
    data: {
      id,
      name: `Stage 8G ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role,
      status: "ACTIVE",
    },
  });
  userIds.push(id);
  return { id, name: `Stage 8G ${label}`, email: `${id}@example.test`, role } satisfies Actor;
}

async function approvedBadge(name: string) {
  const definition = await prisma.badgeDefinition.create({
    data: {
      courseId,
      name: `${name} ${suffix}`,
      createdByUserId: faculty.id,
      status: "APPROVED",
    },
  });
  const version = await prisma.badgeDefinitionVersion.create({
    data: {
      badgeDefinitionId: definition.id,
      version: 1,
      name: `${name} ${suffix}`,
      description: "Monitoring badge",
      competencies: "Monitoring",
      assessmentCriteria: "Monitoring criteria",
      criteria: "Monitoring criteria",
      issuingInstitution: "Holy Angel University",
      imagePath: "badges/monitoring.png",
      status: "APPROVED",
      createdByUserId: faculty.id,
      approvedByUserId: admin.id,
      approvedAt: new Date(),
    },
  });
  return { definition, version };
}

beforeAll(async () => {
  admin = await user("admin", "ADMIN");
  faculty = await user("faculty", "FACULTY");
  const course = await prisma.course.create({
    data: {
      code: `S8G-${suffix}`,
      normalizedCode: `s8g-${suffix}`,
      title: "Monitoring Course",
      description: "Monitoring integration",
    },
  });
  courseId = course.id;
  const classRecord = await prisma.class.create({
    data: {
      ownerUserId: faculty.id,
      courseId,
      courseCode: course.code,
      title: course.title,
      section: "A",
      term: "First Semester",
      academicYear: "2026-2027",
      status: "ACTIVE",
    },
  });
  classId = classRecord.id;
  for (let index = 0; index < 2; index += 1) {
    const id = `s8g-student-${index}-${suffix}`;
    studentIds.push(id);
    await prisma.student.create({
      data: {
        id,
        studentNumber: `S8G-${suffix}-${index}`,
        firstName: `Student ${index}`,
        lastName: "Monitoring",
        email: `${id}@example.test`,
      },
    });
    await prisma.classStudent.create({
      data: { classId, studentId: id, enrollmentStatus: "ACTIVE" },
    });
  }
  const badge = await approvedBadge("Required Badge");
  badgeDefinitionId = badge.definition.id;
  const other = await approvedBadge("Unassigned Badge");
  otherBadgeId = other.definition.id;
  const template = await prisma.badgeTemplate.create({
    data: {
      classId,
      ownerUserId: faculty.id,
      name: badge.definition.name,
      description: "Monitoring badge",
      criteria: "Monitoring criteria",
      imagePath: "badges/monitoring.png",
      status: "ACTIVE",
    },
  });
  await prisma.classBadgeAssignment.create({
    data: {
      classId,
      badgeDefinitionId,
      badgeDefinitionVersionId: badge.version.id,
      badgeTemplateId: template.id,
      assignedByUserId: faculty.id,
      status: "ACTIVE",
    },
  });
  await prisma.requiredBadgeMapping.create({
    data: {
      courseId,
      term: "First Semester",
      gradingPeriod: "Prelim",
      badgeDefinitionId,
      deadlineAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdByUserId: admin.id,
    },
  });
  await prisma.requiredBadgeMapping.create({
    data: {
      courseId,
      term: "First Semester",
      gradingPeriod: "Midterm",
      badgeDefinitionId: otherBadgeId,
      createdByUserId: admin.id,
    },
  });
  await prisma.badgeIssuance.create({
    data: {
      publicId: `m${suffix}`.padEnd(32, "x").slice(0, 32),
      classId,
      badgeTemplateId: template.id,
      studentId: studentIds[0]!,
      issuerUserId: faculty.id,
      status: "ACTIVE",
      issuedAt: new Date(),
      recipientSnapshotJson: {},
      achievementSnapshotJson: {},
      issuerSnapshotJson: {},
      credentialJson: {},
      snapshotVersion: 1,
    },
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.monitoringReminder.deleteMany({
    where: { recipientUserId: { in: userIds } },
  });
  await prisma.badgeIssuance.deleteMany({ where: { classId } });
  await prisma.classBadgeAssignment.deleteMany({ where: { classId } });
  await prisma.badgeTemplate.deleteMany({ where: { classId } });
  await prisma.requiredBadgeMapping.deleteMany({ where: { courseId } });
  await prisma.badgeDefinitionVersion.deleteMany({
    where: { badgeDefinitionId: { in: [badgeDefinitionId, otherBadgeId] } },
  });
  await prisma.badgeDefinition.deleteMany({
    where: { id: { in: [badgeDefinitionId, otherBadgeId] } },
  });
  await prisma.classStudent.deleteMany({ where: { classId } });
  await prisma.class.deleteMany({ where: { id: classId } });
  await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("Stage 8G monitoring", () => {
  it("computes coverage, outstanding students, missing assignments and never-issued students", async () => {
    const report = await getMonitoringReport(admin, {
      term: "First Semester",
      pageSize: 50,
    });
    const required = report.rows.find((row) => row.badgeDefinitionId === badgeDefinitionId);
    expect(required).toMatchObject({
      facultyName: "Stage 8G faculty",
      courseCode: `S8G-${suffix}`,
      enrolled: 2,
      issued: 1,
      notIssued: 1,
      coverage: 50,
      status: "OUTSTANDING",
      eligibility: "UNKNOWN",
    });
    const missingAssignment = report.rows.find((row) => row.badgeDefinitionId === otherBadgeId);
    expect(missingAssignment?.status).toBe("BADGE_NOT_ASSIGNED");
    expect(report.students).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ studentId: studentIds[1], badgeDefinitionId }),
      ]),
    );
    const never = await getMonitoringReport(admin, { mode: "never", pageSize: 50 });
    expect(never.studentsWithNoBadges.map((item) => item.studentId)).toContain(studentIds[1]);
  });

  it("makes revoked issuance outstanding again and enforces monitoring permission", async () => {
    await prisma.badgeIssuance.updateMany({ where: { classId }, data: { status: "REVOKED" } });
    const report = await getMonitoringReport(admin, { gradingPeriod: "Prelim" });
    expect(report.rows[0]?.issued).toBe(0);
    expect(report.rows[0]?.notIssued).toBe(2);
    const facultyReport = await getMonitoringReport(faculty, {});
    expect(facultyReport.rows.some((row) => row.classId === classId)).toBe(true);
    expect(facultyReport.rows.every((row) => row.facultyId === faculty.id)).toBe(true);
  });
});

const reminderConfig = {
  batchSize: 10,
  claimLeaseSeconds: 120,
  maxAttempts: 3,
  retryBaseDelaySeconds: 60,
  deliveryChannel: "mailpit" as const,
  recipientPolicy: "local" as const,
  externalEnabled: false,
  controlledAcceptanceOnly: false,
  allowlist: [],
};

describe("Stage 8J.4 manual reminders", () => {
  it("authorizes, queues, deduplicates and sends an isolated reminder without student details", async () => {
    const key = `${classId}|${badgeDefinitionId}`;
    const preview = await previewMonitoringReminders(admin, [key]);
    expect(preview.groups).toHaveLength(1);
    expect(preview.groups[0]?.facultyName).toBe("Stage 8G faculty");
    expect(preview.groups[0]?.recipientEmail).toBe("s8g-faculty-" + suffix + "@example.test");

    const first = await queueMonitoringReminders(admin, [key]);
    expect(first.created).toHaveLength(1);
    const duplicate = await queueMonitoringReminders(admin, [key]);
    expect(duplicate.created).toHaveLength(0);

    const sent: Array<{ to: string; text: string }> = [];
    const result = await processMonitoringReminders(
      prisma,
      {
        send: async ({ to, email }) => {
          sent.push({ to, text: email.text });
          return { messageId: "reminder-1" };
        },
      },
      reminderConfig,
    );
    expect(result.processed).toBeGreaterThanOrEqual(1);
    expect(sent[0]?.to).toBe("s8g-faculty-" + suffix + "@example.test");
    expect(sent[0]?.text).toContain("outstanding digital badge issuance requirements");
    expect(sent[0]?.text).toContain("Stage 8G faculty");
    expect(sent[0]?.text).toContain(`S8G-${suffix}`);
    expect(sent[0]?.text).not.toContain("Student 0");
    expect(sent[0]?.text).not.toContain("2026-0");
    const row = await prisma.monitoringReminder.findFirstOrThrow({
      where: { recipientUserId: faculty.id },
    });
    expect(row.status).toBe("SENT");
    expect(row.providerStatus).toBe("ACCEPTED");
    const audit = await prisma.auditLog.findFirst({
      where: { action: "monitoring.reminder_sent", entityId: row.id },
    });
    expect(audit?.actorUserId).toBe(admin.id);
  });

  it("denies standard faculty without reminder permission", async () => {
    await expect(
      previewMonitoringReminders(faculty, [`${classId}|${badgeDefinitionId}`]),
    ).rejects.toThrow(/permission/i);
  });
});
