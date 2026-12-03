import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/prisma";
import { processBrevoDeliveryEvent } from "./notification-delivery-event-service";
const p = "s8j8-faculty-webhook-";
const userId = p + "user";
const notificationId = p + "notification";
const messageId = `<${p}message@example.test>`;
const recipient = p + "recipient@example.test";
async function cleanup() {
  await prisma.notificationDeliveryEvent.deleteMany({
    where: { providerEventId: { startsWith: p } },
  });
  await prisma.facultyNotification.deleteMany({ where: { id: notificationId } });
  await prisma.user.deleteMany({ where: { id: userId } });
}
beforeEach(async () => {
  await cleanup();
  await prisma.user.create({
    data: {
      id: userId,
      name: "S8J8 Faculty",
      email: recipient,
      normalizedEmail: recipient,
      passwordHash: "not-used",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  await prisma.facultyNotification.create({
    data: {
      id: notificationId,
      userId,
      type: "WELCOME",
      status: "SENT",
      dedupeKey: p + "dedupe",
      recipientEmail: recipient,
      recipientName: "S8J8 Faculty",
      providerMessageId: messageId,
      providerStatus: "ACCEPTED",
      sentAt: new Date("2026-11-02T07:59:00Z"),
      createdByUserId: userId,
    },
  });
});
afterEach(cleanup);
describe("faculty notification webhook", () => {
  it("projects delivered and duplicate events", async () => {
    const event = {
      id: p + "event-1",
      event: "delivered",
      email: recipient,
      "message-id": messageId,
      date: "2026-11-02T08:00:00.000Z",
    };
    await expect(processBrevoDeliveryEvent(prisma, event)).resolves.toMatchObject({
      status: "APPLIED",
    });
    const row = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: notificationId },
    });
    expect(row.providerStatus).toBe("DELIVERED");
    await expect(processBrevoDeliveryEvent(prisma, event)).resolves.toEqual({
      status: "DUPLICATE",
    });
  });
});
