import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import { createClass } from "@/modules/classes/services/class-service";
import { createCourse } from "@/modules/catalog/services/course-service";
import type { Actor } from "@/modules/identity/types";
import { addStudent, setEnrollmentStatus } from "@/modules/rosters/services/roster-service";
import { prisma } from "@/platform/db/prisma";

import type { DeliveryWorkerConfig } from "./delivery-worker";
import { processEnrollmentNotifications } from "./enrollment-notification-service";

const suffix = randomUUID().slice(0, 8);
let admin: Actor;
let faculty: Actor;
let courseId = "";
let classId = "";
let studentId = "";
const userIds: string[] = [];
const extraStudentIds: string[] = [];

async function subject(label: string, role: "ADMIN" | "FACULTY") {
  const id = `s8f-${label}-${suffix}`;
  const created = await prisma.user.create({
    data: {
      id,
      name: `Stage 8F ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role,
      status: "ACTIVE",
    },
  });
  userIds.push(created.id);
  return { id: created.id, name: created.name, email: created.email, role } satisfies Actor;
}

const config: DeliveryWorkerConfig = {
  batchSize: 20,
  claimLeaseSeconds: 120,
  maxAttempts: 3,
  retryBaseDelaySeconds: 60,
  deliveryChannel: "mailpit",
  recipientPolicy: "local",
  externalEnabled: false,
  controlledAcceptanceOnly: false,
  allowlist: [],
};

async function safe(operation: () => Promise<unknown>) {
  try {
    await operation();
  } catch {
    // Disposable integration database.
  }
}

beforeAll(async () => {
  admin = await subject("admin", "ADMIN");
  faculty = await subject("faculty", "FACULTY");
  const course = await createCourse(admin, {
    code: `S8F-${suffix}`,
    title: "Stage 8F Notifications",
    description: "Enrollment notification integration",
    programs: "BS Computer Science",
  });
  courseId = course.id;
  const createdClass = await createClass(faculty, {
    courseCode: course.code,
    title: course.title,
    section: "1",
    term: "First Semester",
    academicYear: "2026-2027",
    description: "",
  });
  classId = createdClass.id;
});

afterAll(async () => {
  await safe(() => prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } }));
  await safe(() => prisma.enrollmentNotification.deleteMany({ where: { classId } }));
  await safe(() => prisma.studentToken.deleteMany({ where: { studentId } }));
  await safe(() => prisma.classStudent.deleteMany({ where: { classId } }));
  await safe(() => prisma.class.deleteMany({ where: { id: classId } }));
  await safe(() =>
    prisma.student.deleteMany({ where: { id: { in: [studentId, ...extraStudentIds] } } }),
  );
  await safe(() => prisma.course.deleteMany({ where: { id: courseId } }));
  await safe(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }));
});

describe("enrollment notifications", () => {
  it("queues one welcome per enrollment transition and one removal notice", async () => {
    const student = await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-001`,
      firstName: "Notify",
      lastName: "Student",
      email: `s8f-student-${suffix}@example.test`,
    });
    studentId = student.id;
    const first = await prisma.enrollmentNotification.findMany({
      where: { classId, studentId },
    });
    expect(first).toHaveLength(1);
    expect(first[0]?.type).toBe("STUDENT_WELCOME");

    await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-001`,
      firstName: "Notify",
      lastName: "Student",
      email: `s8f-student-${suffix}@example.test`,
    });
    expect(await prisma.enrollmentNotification.count({ where: { classId, studentId } })).toBe(1);

    await setEnrollmentStatus(faculty, classId, studentId, "REMOVED");
    const afterRemoval = await prisma.enrollmentNotification.findMany({
      where: { classId, studentId },
      orderBy: { createdAt: "asc" },
    });
    expect(afterRemoval.map((row) => row.type)).toEqual(["STUDENT_WELCOME", "STUDENT_REMOVED"]);

    await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-001`,
      firstName: "Notify",
      lastName: "Student",
      email: `s8f-student-${suffix}@example.test`,
    });
    const afterReenrollment = await prisma.enrollmentNotification.findMany({
      where: { classId, studentId },
      orderBy: { createdAt: "asc" },
    });
    expect(afterReenrollment.map((row) => row.type)).toEqual([
      "STUDENT_WELCOME",
      "STUDENT_REMOVED",
      "STUDENT_WELCOME",
    ]);
  });

  it("sends an account notice without credentials when an account already exists, and a removal notice that retains the account", async () => {
    const student = await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-002`,
      firstName: "Existing",
      lastName: "Account",
      email: `s8f-existing-${suffix}@example.test`,
    });
    extraStudentIds.push(student.id);
    const userId = `s8f-existing-user-${suffix}`;
    userIds.push(userId);
    await prisma.user.create({
      data: {
        id: userId,
        name: "Existing Account",
        email: `s8f-existing-${suffix}@example.test`,
        normalizedEmail: `s8f-existing-${suffix}@example.test`,
        passwordHash: "not-used-by-integration-test",
        role: "STUDENT",
        status: "ACTIVE",
      },
    });
    await prisma.studentAccount.create({
      data: {
        userId,
        studentId: student.id,
        activatedAt: new Date(),
        firstLoginAt: new Date(),
        lastLoginAt: new Date(),
      },
    });

    const sent: Array<{ to: string; subject: string; text: string }> = [];
    const smtp = {
      send: async ({ to, email }: { to: string; email: { subject: string; text: string } }) => {
        sent.push({ to, subject: email.subject, text: email.text });
        return { messageId: `existing-${sent.length}` };
      },
    };
    await processEnrollmentNotifications(prisma, smtp, config);
    const existingMessages = sent.filter(
      (message) => message.to === `s8f-existing-${suffix}@example.test`,
    );
    expect(existingMessages.some((message) => message.text.includes("existing account"))).toBe(
      true,
    );
    expect(
      existingMessages.some((message) => message.text.includes("Activate your student account")),
    ).toBe(false);
    expect(
      await prisma.studentToken.count({
        where: { studentId: student.id, type: "ACTIVATION" },
      }),
    ).toBe(0);

    await setEnrollmentStatus(faculty, classId, student.id, "REMOVED");
    const removalSent: Array<{ subject: string; text: string }> = [];
    const removalSmtp = {
      send: async ({ email }: { email: { subject: string; text: string } }) => {
        removalSent.push({ subject: email.subject, text: email.text });
        return { messageId: `removal-${removalSent.length}` };
      },
    };
    await processEnrollmentNotifications(prisma, removalSmtp, config);
    expect(removalSent.some((message) => message.subject.includes("Removed from"))).toBe(true);
    expect(
      await prisma.studentAccount.findUnique({ where: { studentId: student.id } }),
    ).not.toBeNull();
  });

  it("delivers queued notices through the worker without storing raw activation tokens", async () => {
    await setEnrollmentStatus(faculty, classId, studentId, "REMOVED");
    await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-001`,
      firstName: "Notify",
      lastName: "Student",
      email: `s8f-student-${suffix}@example.test`,
    });
    const sent: Array<{ to: string; subject: string; text: string }> = [];
    const smtp = {
      send: async ({ to, email }: { to: string; email: { subject: string; text: string } }) => {
        sent.push({ to, subject: email.subject, text: email.text });
        return { messageId: `message-${sent.length}` };
      },
    };
    // Only the latest welcome is still actionable; queued rows may include prior states.
    const before = await prisma.enrollmentNotification.count({
      where: { classId, studentId, status: { in: ["PENDING", "RETRY_SCHEDULED"] } },
    });
    expect(before).toBeGreaterThan(0);
    const result = await processEnrollmentNotifications(prisma, smtp, config);
    expect(result.processed).toBe(before);
    expect(result.mailStatus).toBe("ready");
    expect(sent.length).toBe(before);
    expect(sent.some((message) => message.subject.includes("Welcome to"))).toBe(true);

    const rows = await prisma.enrollmentNotification.findMany({
      where: { classId, studentId },
    });
    expect(rows.every((row) => row.status === "SENT")).toBe(true);
    expect(rows.every((row) => row.providerStatus === "ACCEPTED")).toBe(true);
    const tokens = await prisma.studentToken.findMany({
      where: { studentId, type: "ACTIVATION" },
      select: { tokenHash: true },
    });
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.every((token) => token.tokenHash.length === 64)).toBe(true);
  });
});
