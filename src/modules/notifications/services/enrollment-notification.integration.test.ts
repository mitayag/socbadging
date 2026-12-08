import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import { createClass } from "@/modules/classes/services/class-service";
import { createCourse } from "@/modules/catalog/services/course-service";
import type { Actor } from "@/modules/identity/types";
import { addStudent, setEnrollmentStatus } from "@/modules/rosters/services/roster-service";
import { activateStudentAccount } from "@/modules/student/services/student-account-service";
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
    classCode: `S8F-${suffix}`,
    courseId: course.id,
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

  it("issues a first-time activation link for an existing account confirmed never logged in, then retains it on removal", async () => {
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
        loginStatus: "CONFIRMED_NEVER",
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
    const activationMessage = existingMessages.find((message) =>
      message.text.includes("Activate Student Account"),
    );
    expect(activationMessage).toBeDefined();
    const token = activationMessage?.text.match(/activate\/([A-Za-z0-9_-]+)/)?.[1];
    expect(token).toBeTruthy();
    const activationToken = await prisma.studentToken.findFirst({
      where: { studentId: student.id, type: "ACTIVATION" },
    });
    expect(activationToken?.userId).toBe(userId);
    await activateStudentAccount(token!, "FirstTimePass!2026");
    const activatedAccount = await prisma.studentAccount.findUnique({
      where: { studentId: student.id },
    });
    expect(activatedAccount?.userId).toBe(userId);
    expect(activatedAccount?.loginStatus).toBe("CONFIRMED_NEVER");
    expect(await prisma.studentAccount.count({ where: { studentId: student.id } })).toBe(1);
    expect(
      await prisma.studentToken.findUnique({ where: { id: activationToken!.id } }),
    ).toMatchObject({ usedAt: expect.any(Date) });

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

  it("does not auto-issue credentials when historical login status is unknown", async () => {
    const student = await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-003`,
      firstName: "Unknown",
      lastName: "History",
      email: `s8f-unknown-${suffix}@example.test`,
    });
    extraStudentIds.push(student.id);
    const userId = `s8f-unknown-user-${suffix}`;
    userIds.push(userId);
    await prisma.user.create({
      data: {
        id: userId,
        name: "Unknown History",
        email: `s8f-unknown-${suffix}@example.test`,
        normalizedEmail: `s8f-unknown-${suffix}@example.test`,
        passwordHash: "not-used-by-integration-test",
        role: "STUDENT",
        status: "ACTIVE",
      },
    });
    await prisma.studentAccount.create({
      data: { userId, studentId: student.id, loginStatus: "UNKNOWN" },
    });
    const sent: Array<{ to: string; text: string }> = [];
    await processEnrollmentNotifications(
      prisma,
      {
        send: async ({ to, email }) => {
          sent.push({ to, text: email.text });
          return { messageId: `unknown-${sent.length}` };
        },
      },
      config,
    );
    const message = sent.find((item) => item.to === `s8f-unknown-${suffix}@example.test`);
    expect(message?.text).toContain("An account already exists for this student record");
    expect(message?.text).not.toContain("Activate Student Account");
    expect(
      await prisma.studentToken.count({
        where: { studentId: student.id, type: "ACTIVATION" },
      }),
    ).toBe(0);
  });

  it("rotates activation links on retry and keeps only one active token", async () => {
    const student = await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-004`,
      firstName: "Retry",
      lastName: "Student",
      email: `s8f-retry-${suffix}@example.test`,
    });
    extraStudentIds.push(student.id);
    const first = await processEnrollmentNotifications(
      prisma,
      {
        send: async () => {
          throw Object.assign(new Error("mail down"), { responseCode: 550 });
        },
      },
      config,
    );
    expect(first.mailStatus).toBe("degraded");
    const failedRow = await prisma.enrollmentNotification.findFirstOrThrow({
      where: { studentId: student.id, type: "STUDENT_WELCOME" },
    });
    expect(failedRow.status).toBe("RETRY_SCHEDULED");
    const firstTokenId = failedRow.activationTokenId;
    expect(firstTokenId).toBeTruthy();

    const sent: string[] = [];
    await processEnrollmentNotifications(
      prisma,
      {
        send: async ({ email }) => {
          sent.push(email.text);
          return { messageId: "retry-ok" };
        },
      },
      config,
      new Date(Date.now() + 2 * 60 * 60 * 1000),
    );
    const retriedRow = await prisma.enrollmentNotification.findUniqueOrThrow({
      where: { id: failedRow.id },
    });
    expect(retriedRow.status).toBe("SENT");
    expect(retriedRow.activationTokenId).not.toBe(firstTokenId);
    const tokens = await prisma.studentToken.findMany({
      where: { studentId: student.id, type: "ACTIVATION" },
      orderBy: { createdAt: "asc" },
    });
    expect(tokens).toHaveLength(2);
    expect(tokens.filter((token) => token.usedAt === null)).toHaveLength(1);
    expect(tokens[0]?.usedAt).not.toBeNull();
    expect(sent.some((text) => text.includes("Activate Student Account"))).toBe(true);
  });

  it("preserves a still-valid activation link after ambiguous SMTP failure", async () => {
    const student = await addStudent(faculty, classId, {
      studentNumber: `S8F-${suffix}-005`,
      firstName: "Ambiguous",
      lastName: "Delivery",
      email: `s8f-ambiguous-${suffix}@example.test`,
    });
    extraStudentIds.push(student.id);
    await processEnrollmentNotifications(
      prisma,
      {
        send: async () => {
          throw Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
        },
      },
      config,
    );
    const failed = await prisma.enrollmentNotification.findFirstOrThrow({
      where: { studentId: student.id, type: "STUDENT_WELCOME" },
    });
    const tokenId = failed.activationTokenId;
    expect(tokenId).toBeTruthy();
    const sent: string[] = [];
    await processEnrollmentNotifications(
      prisma,
      {
        send: async ({ email }) => {
          sent.push(email.text);
          return { messageId: "ambiguous-retry" };
        },
      },
      config,
      new Date(Date.now() + 2 * 60 * 60 * 1000),
    );
    const retried = await prisma.enrollmentNotification.findUniqueOrThrow({
      where: { id: failed.id },
    });
    expect(retried.status).toBe("SENT");
    expect(retried.activationTokenId).toBe(tokenId);
    expect(await prisma.studentToken.count({ where: { studentId: student.id } })).toBe(1);
    expect(sent.some((text) => text.includes("already sent"))).toBe(true);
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
