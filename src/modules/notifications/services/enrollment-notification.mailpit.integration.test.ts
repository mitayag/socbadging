import { randomUUID } from "node:crypto";

import { hash } from "argon2";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as login } from "@/app/api/auth/login/route";
import type { Actor } from "@/modules/identity/types";
import {
  activateStudentAccount,
  requestStudentRecovery,
  resetStudentPassword,
} from "@/modules/student/services/student-account-service";
import { sendStudentAccountEmail } from "@/modules/student/services/student-email-service";
import {
  addStudent,
  bulkResendWelcome,
  setEnrollmentStatus,
} from "@/modules/rosters/services/roster-service";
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
const extraStudentIds: string[] = [];
let faculty: Actor;
let courseId = "";
let classId = "";
let studentId = "";
const studentEmail = `v112-mailpit-${suffix}@example.test`;

const canonical = "https://socbadging.hausoc.org";
const previousAppUrl = process.env.APP_URL;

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
  return (await response.json()) as { Subject: string; Text: string; HTML: string };
}

function linksIn(value: string): URL[] {
  return [...value.matchAll(/https?:\/\/[^\s"'<>]+/g)].map((match) => new URL(match[0]));
}

function tokenFrom(url: URL | undefined) {
  if (!url) throw new Error("Expected authentication URL");
  return decodeURIComponent(url.pathname.split("/").filter(Boolean).at(-1) ?? "");
}

function expectDirectFallback(text: { Text: string; HTML: string }, url: URL | undefined) {
  expect(url).toBeDefined();
  expect(text.Text).toContain(
    "Having trouble opening the button? Copy the complete address below and paste it into your browser's address bar.",
  );
  expect(text.Text).toContain(url!.toString());
  expect(text.HTML).toContain('data-direct-url-fallback="true"');
  expect(text.HTML).toContain(url!.toString());
}

async function loginStudent(email: string, password: string) {
  return login(
    new Request(`${canonical}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: canonical },
      body: JSON.stringify({ email, password, portal: "student" }),
    }),
  );
}

describe.skipIf(!enabled)("v1.1.2 enrollment notification Mailpit delivery", () => {
  beforeAll(async () => {
    process.env.APP_URL = canonical;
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
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    const studentIds = [studentId, ...extraStudentIds];
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.studentAccount.deleteMany({ where: { studentId: { in: studentIds } } });
    await prisma.studentToken.deleteMany({ where: { studentId: { in: studentIds } } });
    await prisma.enrollmentNotification.deleteMany({ where: { classId } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: studentIds } }] },
    });
    await prisma.classStudent.deleteMany({ where: { classId } });
    await prisma.class.deleteMany({ where: { id: classId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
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
    expect(text.Subject).toBe(
      `Welcome to HAU SOC Digital Skills Badging System — V112M-${suffix} M`,
    );
    expect(text.HTML).toContain("Welcome to the Digital Skills Badging System!");
    expect(text.HTML).toContain("Class code");
    expect(text.HTML).toContain("Registered login username");
    expect(text.HTML).toContain("Pending activation");
    expect(text.HTML).toContain("Activate Student Account");
    expect(text.HTML).toContain("Philippine time");
    expect(text.HTML).toContain("GMT+8");
    expect(text.HTML).toContain('alt="Holy Angel University School of Computing logo"');
    expect(text.Text).toContain(`V112M-${suffix}`);
    const links = linksIn(`${text.Text}\n${text.HTML}`);
    const activation = links.find((url) => url.pathname.startsWith("/student/activate/"));
    expect(activation?.origin).toBe(canonical);
    expectDirectFallback(text, activation);
    expect(`${text.Text}${text.HTML}`).not.toContain("localhost");
    const notification = await prisma.enrollmentNotification.findFirstOrThrow({
      where: { classId, studentId, type: "STUDENT_WELCOME" },
    });
    expect(notification.status).toBe("SENT");
    expect(notification.providerStatus).toBe("ACCEPTED");
  });

  it("uses the canonical URL when resending a welcome after the prior link expires", async () => {
    await prisma.studentToken.updateMany({
      where: { studentId, type: "ACTIVATION" },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    const resent = await bulkResendWelcome(faculty, classId, [studentId]);
    expect(resent.resent).toBe(1);
    const smtp = createSmtpTransport({
      host: smtpHost!,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging <badges@example.test>",
    });
    await processEnrollmentNotifications(prisma, smtp, config);
    const messages = await messagesFor(studentEmail);
    const welcome = messages.find((message) => message.Subject.includes("Welcome"));
    expect(welcome).toBeDefined();
    const text = await messageText(welcome!.ID);
    const activation = linksIn(`${text.Text}\n${text.HTML}`).find((url) =>
      url.pathname.startsWith("/student/activate/"),
    );
    expect(activation?.origin).toBe(canonical);
    expectDirectFallback(text, activation);
    expect(`${text.Text}${text.HTML}`).not.toContain("localhost");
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
    const portal = linksIn(`${text.Text}\n${text.HTML}`).find(
      (url) => url.pathname === "/student/login",
    );
    expect(portal?.origin).toBe(canonical);
    expect(`${text.Text}${text.HTML}`).not.toContain("localhost");
    const count = await prisma.enrollmentNotification.count({
      where: { classId, studentId, type: "STUDENT_REMOVED", status: "SENT" },
    });
    expect(count).toBe(1);
  });

  it("delivers the student password recovery email with the canonical production URL", async () => {
    const studentUser = await prisma.user.create({
      data: {
        id: `v112-mailpit-student-user-${suffix}`,
        name: "Mailpit Student",
        email: studentEmail,
        normalizedEmail: studentEmail,
        passwordHash: await hash("Old-Student-Password!2026", { type: 2 }),
        role: "STUDENT",
        status: "ACTIVE",
      },
    });
    userIds.push(studentUser.id);
    await prisma.studentAccount.create({
      data: {
        studentId,
        userId: studentUser.id,
        loginStatus: "PREVIOUSLY_LOGGED_IN",
      },
    });
    const recovery = await requestStudentRecovery(studentEmail);
    expect(recovery).not.toBeNull();
    process.env.SMTP_HOST = smtpHost!;
    process.env.SMTP_PORT = String(smtpPort);
    process.env.EMAIL_DELIVERY_MODE = "mailpit";
    await sendStudentAccountEmail({
      kind: "RECOVERY",
      studentId,
      to: studentEmail,
      firstName: "Mailpit",
      token: recovery!.token,
      expiresAt: recovery!.expiresAt,
    });
    const messages = await messagesFor(studentEmail);
    const reset = messages.find((message) => message.Subject.includes("Reset"));
    expect(reset).toBeDefined();
    const text = await messageText(reset!.ID);
    const links = linksIn(`${text.Text}\n${text.HTML}`);
    const recoveryLink = links.find((url) => url.pathname.startsWith("/student/recover/"));
    expect(recoveryLink?.origin).toBe(canonical);
    expectDirectFallback(text, recoveryLink);
    expect(`${text.Text}${text.HTML}`).not.toContain("localhost");

    expect((await loginStudent(studentEmail, "Old-Student-Password!2026")).status).toBe(200);
    const newPassword = "New-Student-Password!2026";
    await resetStudentPassword(tokenFrom(recoveryLink), newPassword);
    await expect(
      resetStudentPassword(tokenFrom(recoveryLink), "Reuse-Password!2026"),
    ).rejects.toThrow(/invalid or expired/i);
    expect((await loginStudent(studentEmail, "Old-Student-Password!2026")).status).toBe(401);
    expect((await loginStudent(studentEmail, newPassword)).status).toBe(200);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "student.password_reset", entityId: studentId },
    });
    expect(JSON.stringify(audit.contextJson)).not.toContain(tokenFrom(recoveryLink));
    expect(JSON.stringify(audit.contextJson)).not.toContain("https://");
  });

  it("delivers removal and re-enrollment notices with the existing account state", async () => {
    const email = `v112-mailpit-reenroll-${suffix}@example.test`;
    const student = await addStudent(faculty, classId, {
      studentNumber: `V112R-${suffix}`,
      firstName: "Reenroll",
      lastName: "Student",
      email,
    });
    extraStudentIds.push(student.id);
    const user = await prisma.user.create({
      data: {
        id: `v112-mailpit-reenroll-user-${suffix}`,
        name: "Reenroll Student",
        email,
        normalizedEmail: email,
        passwordHash: await hash("Existing-Reenroll-Password!2026", { type: 2 }),
        role: "STUDENT",
        status: "ACTIVE",
      },
    });
    userIds.push(user.id);
    await prisma.studentAccount.create({
      data: { studentId: student.id, userId: user.id, loginStatus: "PREVIOUSLY_LOGGED_IN" },
    });
    const smtp = createSmtpTransport({
      host: smtpHost!,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging <badges@example.test>",
    });
    await setEnrollmentStatus(faculty, classId, student.id, "REMOVED");
    await processEnrollmentNotifications(prisma, smtp, config);
    const removal = (await messagesFor(email)).find((message) =>
      message.Subject.includes("Removed"),
    );
    expect(removal).toBeDefined();
    const removalText = await messageText(removal!.ID);
    expect(removalText.Text).toContain("Student: Reenroll Student");
    expect(removalText.Text).toContain(
      "account, earned badges and credential records are retained",
    );
    expect(removalText.HTML).toContain("are not deleted");

    await addStudent(faculty, classId, {
      studentNumber: `V112R-${suffix}`,
      firstName: "Reenroll",
      lastName: "Student",
      email,
    });
    await processEnrollmentNotifications(prisma, smtp, config);
    const welcome = (await messagesFor(email)).find((message) =>
      message.Subject.includes("Welcome"),
    );
    expect(welcome).toBeDefined();
    const welcomeText = await messageText(welcome!.ID);
    expect(welcomeText.Text).toContain("existing password remains valid");
    expect(welcomeText.Text).toContain("Forgot Password");
    expect(welcomeText.HTML).not.toContain("Activate Student Account");
    expect(welcomeText.Text).not.toContain("localhost");
  });

  it("completes student activation from the emailed direct URL and signs in", async () => {
    const email = `v112-mailpit-activate-${suffix}@example.test`;
    const activatedStudent = await addStudent(faculty, classId, {
      studentNumber: `V112A-${suffix}`,
      firstName: "Mailpit",
      lastName: "Activation",
      email,
    });
    extraStudentIds.push(activatedStudent.id);
    const smtp = createSmtpTransport({
      host: smtpHost!,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging <badges@example.test>",
    });
    await processEnrollmentNotifications(prisma, smtp, config);
    const messages = await messagesFor(email);
    expect(messages.length).toBeGreaterThan(0);
    const text = await messageText(messages[0]!.ID);
    const activation = linksIn(`${text.Text}\n${text.HTML}`).find((url) =>
      url.pathname.startsWith("/student/activate/"),
    );
    expect(activation?.origin).toBe(canonical);
    expectDirectFallback(text, activation);
    const password = "Activated-Student-Password!2026";
    const activated = await activateStudentAccount(tokenFrom(activation), password);
    userIds.push(activated.userId);
    await expect(activateStudentAccount(tokenFrom(activation), password)).rejects.toThrow(
      /invalid|expired|used/i,
    );
    expect((await loginStudent(email, password)).status).toBe(200);

    await clearMailpit();
    const resentActivated = await bulkResendWelcome(faculty, classId, [activatedStudent.id]);
    expect(resentActivated.resent).toBe(1);
    await processEnrollmentNotifications(prisma, smtp, config);
    const activatedMessages = await messagesFor(email);
    const activatedWelcome = activatedMessages.find((message) =>
      message.Subject.includes("Welcome"),
    );
    expect(activatedWelcome).toBeDefined();
    const activatedText = await messageText(activatedWelcome!.ID);
    expect(activatedText.Subject).toBe(
      `Welcome to HAU SOC Digital Skills Badging System — V112M-${suffix} M`,
    );
    expect(activatedText.HTML).toContain("existing password remains valid");
    expect(activatedText.HTML).toContain("Open Student Portal");
    expect(activatedText.HTML).toContain("Forgot Password");
    expect(activatedText.HTML).not.toContain("Activate Student Account");
    expect(activatedText.HTML).not.toContain("Pending activation");
    expect(activatedText.HTML).toContain('alt="Holy Angel University School of Computing logo"');
  });
});
