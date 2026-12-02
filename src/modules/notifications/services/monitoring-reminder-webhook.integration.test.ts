import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/platform/db/prisma";

import { processBrevoDeliveryEvent } from "./notification-delivery-event-service";

const prefix = "s8j5a-reminder-webhook-";
const userId = `${prefix}user`;
const reminderId = `${prefix}reminder`;
const messageId = `<${prefix}message@example.test>`;
const recipient = `${prefix}recipient@example.test`;

async function cleanup() {
  await prisma.notificationDeliveryEvent.deleteMany({
    where: { providerEventId: { startsWith: prefix } },
  });
  await prisma.monitoringReminder.deleteMany({ where: { id: reminderId } });
  await prisma.user.deleteMany({ where: { id: userId } });
}

beforeEach(async () => {
  await cleanup();
  await prisma.user.create({
    data: {
      id: userId,
      name: "S8J5A Reminder Faculty",
      email: recipient,
      normalizedEmail: recipient,
      passwordHash: "not-used",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  await prisma.monitoringReminder.create({
    data: {
      id: reminderId,
      dedupeKey: `${prefix}dedupe`,
      recipientUserId: userId,
      recipientEmail: recipient,
      recipientName: "S8J5A Reminder Faculty",
      requirementsJson: [],
      status: "SENT",
      providerMessageId: messageId,
      providerStatus: "ACCEPTED",
      sentAt: new Date("2026-11-02T07:59:00Z"),
      createdByUserId: userId,
    },
  });
});

afterEach(cleanup);

describe("monitoring reminder webhook correlation", () => {
  it("projects delivered and stale events onto the manual reminder", async () => {
    const event = {
      id: `${prefix}event-1`,
      event: "delivered",
      email: recipient,
      "message-id": messageId,
      date: "2026-11-02T08:00:00.000Z",
    };
    await expect(processBrevoDeliveryEvent(prisma, event)).resolves.toMatchObject({
      status: "APPLIED",
    });
    const row = await prisma.monitoringReminder.findUniqueOrThrow({ where: { id: reminderId } });
    expect(row.providerStatus).toBe("DELIVERED");
    await expect(processBrevoDeliveryEvent(prisma, event)).resolves.toEqual({
      status: "DUPLICATE",
    });
    await expect(
      processBrevoDeliveryEvent(prisma, {
        ...event,
        id: `${prefix}event-2`,
        event: "deferred",
        date: "2026-11-02T07:58:00.000Z",
      }),
    ).resolves.toMatchObject({ status: "STALE" });
  });
});
