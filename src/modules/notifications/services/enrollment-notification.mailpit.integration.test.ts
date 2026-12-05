import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type { Actor } from "@/modules/identity/types";
import { addStudent, setEnrollmentStatus } from "@/modules/rosters/services/roster-service";
import { prisma } from "@/platform/db/prisma";

import { createSmtpTransport } from "./smtp-client";
import type { DeliveryWorkerConfig } from "./delivery-worker";
import { processEnrollmentNotifications } from "./enrollment-notification-service";

const smtpHost = process.env.MAILPIT_SMTP_HOST;
const smtpPort = Number(process.env.MAILPIT_SMTP_PORT ?? 1025);
const apiUrl = process.env.MAILPIT_API_URL;
const enabled = Boolean(smtpHost && apiUrl);
const suffix = randomUUID().slice(0, 8);
const userIds: string[] = [];
let faculty: Actor;
let courseId = "";
let classId = "";
let studentId = "";
const studentEmail = `v112-mailpit-${suffix}@example.test`;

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

async function clearMailpit() {
  if (apiUrl) await fetch(`${apiUrl}/api/v1/messages`, { method: "DELETE" });
}

async function messagesFor(recipient: string) {
  const response = await fetch(
    `${apiUrl}/api/v1/messages?query=${encodeURIComponent(`to:${recipient}`)}`,
  );
  if (!response.ok) throw new Error("Mailpit message list unavailable.");
  const body = (await response.json()) as { messages?: Array<{ ID: string; Subject: string }> };
  return body.messages ?? [];
}

async function messageText(id: string) {
  const response = await fetch(`${apiUrl}/api/v1/message/${id}`);
  if (!response.ok) throw new Error("Mailpit message unavailable.");
  return (await response.json()) as { Subject: string; Text: string };
}

describe.skipIf(!enabled)("v1.1.2 enrollment notification Mailpit delivery", () => {
  beforeAll(async () => {
    await clearMailpit();
    const id = `v112-mailpit-faculty-${suffix}`;
    await prisma.user.create({
      data: {
        id,
        name: "Mailpit Faculty",
        email: `${id}@example.test`,
        normalizedEmail: `${id}@example.test`,
        passwordHash: "not-used-by-integration-test",
        role: "FACULTY",
        status: "ACTIVE",
      },
    });
    userIds.push(id);
    faculty = { id, name: "Mailpit Faculty", email: `${id}@example.test`, role: "FACULTY" };
    const course = await prisma.course.create({
      data: {
        code: `V112M-${suffix}`,
        normalizedCode: `v112m-${suffix}`,
        title: "Mailpit Notification Course",
        description: "Mailpit integration",
      },
    });
    courseId = course.id;
    const classRecord = await prisma.class.create({
      data: {
        ownerUserId: faculty.id,
        courseId,
        courseCode: course.code,
        title: course.title,
        section: "M",
        term: "First Semester",
        academicYear: "2026-2027",
        status: "ACTIVE",
      },
    });
    classId = classRecord.id;
    const student = await addStudent(faculty, classId, {
      studentNumber: `V112M-${suffix}`,
      firstName: "Mailpit",
      lastName: "Student",
      email: studentEmail,
    });
    studentId = student.id;
  });

  afterEach(async () => {
    await clearMailpit();
  });

  afterAll(async () => {
    await prisma.studentToken.deleteMany({ where: { studentId } });
    await prisma.enrollmentNotification.deleteMany({ where: { classId } });
    await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await prisma.classStudent.deleteMany({ where: { classId } });
    await prisma.class.deleteMany({ where: { id: classId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.student.deleteMany({ where: { id: studentId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  });

  it("delivers the welcome email with an activation link through SMTP", async () => {
    const smtp = createSmtpTransport({
      host: smtpHost!,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging <badges@example.test>",
    });
    await processEnrollmentNotifications(prisma, smtp, config);
    const messages = await messagesFor(studentEmail);
    expect(messages.length).toBeGreaterThan(0);
    const text = await messageText(messages[0]!.ID);
    expect(text.Subject).toContain("Welcome");
    expect(text.Text).toContain(`V112M-${suffix}`);
    expect(text.Text).toMatch(/activate\//);
    const notification = await prisma.enrollmentNotification.findFirstOrThrow({
      where: { classId, studentId, type: "STUDENT_WELCOME" },
    });
    expect(notification.status).toBe("SENT");
    expect(notification.providerStatus).toBe("ACCEPTED");
  });

  it("delivers exactly one removal notice through SMTP", async () => {
    const smtp = createSmtpTransport({
      host: smtpHost!,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging <badges@example.test>",
    });
    await setEnrollmentStatus(faculty, classId, studentId, "REMOVED");
    await processEnrollmentNotifications(prisma, smtp, config);
    const messages = await messagesFor(studentEmail);
    const removal = messages.find((message) => message.Subject.includes("Removed"));
    expect(removal).toBeDefined();
    const text = await messageText(removal!.ID);
    expect(text.Text).toContain("removed");
    expect(text.Text).toContain("badges");
    const count = await prisma.enrollmentNotification.count({
      where: { classId, studentId, type: "STUDENT_REMOVED", status: "SENT" },
    });
    expect(count).toBe(1);
  });
});
