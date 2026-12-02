import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/platform/db/prisma";

import { processBrevoDeliveryEvent } from "./notification-delivery-event-service";

const prefix = "stage8f-webhook-";
const ownerId = `${prefix}owner`;
const classId = `${prefix}class`;
const studentId = `${prefix}student`;
const notificationId = `${prefix}notification`;
const messageId = `<${prefix}message@example.test>`;
const recipient = `${prefix}recipient@example.test`;

async function cleanup() {
  await prisma.notificationDeliveryEvent.deleteMany({
    where: { providerEventId: { startsWith: prefix } },
  });
  await prisma.enrollmentNotification.deleteMany({ where: { id: notificationId } });
  await prisma.classStudent.deleteMany({ where: { classId } });
  await prisma.student.deleteMany({ where: { id: studentId } });
  await prisma.class.deleteMany({ where: { id: classId } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
}

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: `${prefix}event-${Math.random().toString(36).slice(2)}`,
    event: "delivered",
    email: recipient,
    "message-id": messageId,
    date: "2026-11-02T08:00:00.000Z",
    ...overrides,
  };
}

beforeEach(async () => {
  await cleanup();
  await prisma.user.create({
    data: {
      id: ownerId,
      name: "Stage 8F Webhook Owner",
      email: `${prefix}owner@example.test`,
      normalizedEmail: `${prefix}owner@example.test`,
      passwordHash: "not-used",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  await prisma.class.create({
    data: {
      id: classId,
      ownerUserId: ownerId,
      courseCode: "S8F-WEBHOOK",
      title: "Stage 8F Webhook",
      section: "A",
      term: "First",
      academicYear: "2026-2027",
      status: "ACTIVE",
    },
  });
  await prisma.student.create({
    data: {
      id: studentId,
      studentNumber: `${prefix}number`,
      firstName: "Webhook",
      lastName: "Recipient",
      email: recipient,
    },
  });
  await prisma.classStudent.create({ data: { classId, studentId, enrollmentStatus: "ACTIVE" } });
  await prisma.enrollmentNotification.create({
    data: {
      id: notificationId,
      studentId,
      classId,
      type: "STUDENT_WELCOME",
      status: "SENT",
      dedupeKey: `${prefix}dedupe`,
      recipientEmail: recipient,
      recipientFirstName: "Webhook",
      studentNumber: `${prefix}number`,
      courseCode: "S8F-WEBHOOK",
      classTitle: "Stage 8F Webhook",
      section: "A",
      term: "First",
      academicYear: "2026-2027",
      facultyName: "Owner",
      effectiveAt: new Date(),
      portalUrl: "http://localhost:3000/student/login",
      providerMessageId: messageId,
      providerStatus: "ACCEPTED",
      sentAt: new Date("2026-11-02T07:59:00.000Z"),
    },
  });
});

afterEach(cleanup);

describe("enrollment notification webhook projection", () => {
  it("applies delivered, replay and out-of-order events to the enrollment queue", async () => {
    const delivered = event();
    await expect(processBrevoDeliveryEvent(prisma, delivered)).resolves.toMatchObject({
      status: "APPLIED",
    });
    const row = await prisma.enrollmentNotification.findUniqueOrThrow({
      where: { id: notificationId },
    });
    expect(row.providerStatus).toBe("DELIVERED");
    expect(row.providerStatusAt).not.toBeNull();
    expect(
      await prisma.notificationDeliveryEvent.count({
        where: { enrollmentNotificationId: notificationId },
      }),
    ).toBe(1);

    await expect(processBrevoDeliveryEvent(prisma, delivered)).resolves.toEqual({
      status: "DUPLICATE",
    });
    await expect(
      processBrevoDeliveryEvent(
        prisma,
        event({ event: "deferred", date: "2026-11-02T07:58:00.000Z" }),
      ),
    ).resolves.toMatchObject({ status: "STALE" });
    const after = await prisma.enrollmentNotification.findUniqueOrThrow({
      where: { id: notificationId },
    });
    expect(after.providerStatus).toBe("DELIVERED");
  });
});
