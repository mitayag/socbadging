import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

import type { BackupNotificationEventType } from "@prisma/client";

import type { Actor } from "@/modules/identity/types";
import type { DeliveryWorkerConfig } from "@/modules/notifications/services/delivery-worker";
import { processBrevoDeliveryEvent } from "@/modules/notifications/services/notification-delivery-event-service";
import type { SmtpTransport } from "@/modules/notifications/services/smtp-client";
import { prisma } from "@/platform/db/prisma";

import {
  listBackupNotifications,
  retryBackupNotification,
} from "./backup-notification-query-service";
import { classifyBackupFailure, queueBackupNotification } from "./backup-notification-queue";
import { loadBackupNotificationConfiguration } from "./backup-notification-settings-core";
import {
  getBackupNotificationSettings,
  updateBackupNotificationSettings,
  type BackupNotificationSettingsInput,
} from "./backup-notification-settings-service";
import { processBackupNotifications } from "./backup-notification-worker";
import { processBackupSchedule } from "./backup-worker";

const suffix = randomUUID();
const adminId = `backup-notify-admin-${suffix}`;
const secondAdminId = `backup-notify-admin2-${suffix}`;
const inactiveAdminId = `backup-notify-inactive-admin-${suffix}`;
const facultyId = `backup-notify-faculty-${suffix}`;
const userIds = [adminId, secondAdminId, inactiveAdminId, facultyId];
const adminEmail = `${adminId}@example.test`;
const secondAdminEmail = `${secondAdminId}@example.test`;
const inactiveAdminEmail = `${inactiveAdminId}@example.test`;
const facultyEmail = `${facultyId}@example.test`;
const emails = [adminEmail, secondAdminEmail, inactiveAdminEmail, facultyEmail];

const jobIds: string[] = [];
const drillIds: string[] = [];
const fetchMock = vi.fn<typeof fetch>();

const admin: Actor = { id: adminId, name: "Backup Notify Admin", email: adminEmail, role: "ADMIN" };
const faculty: Actor = {
  id: facultyId,
  name: "Backup Notify Faculty",
  email: facultyEmail,
  role: "FACULTY",
};

const workerConfig: DeliveryWorkerConfig = {
  batchSize: 20,
  claimLeaseSeconds: 120,
  maxAttempts: 3,
  retryBaseDelaySeconds: 1,
  deliveryChannel: "mailpit",
  recipientPolicy: "local",
  externalEnabled: true,
  controlledAcceptanceOnly: false,
  allowlist: [],
};

function smtpMock() {
  return { send: vi.fn(async () => ({ messageId: `<backup-${randomUUID()}@example.test>` })) };
}

async function createUser(id: string, role: "ADMIN" | "FACULTY", status: "ACTIVE" | "INACTIVE") {
  await prisma.user.create({
    data: {
      id,
      name: id,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "integration-test-only",
      role,
      status,
    },
  });
}

async function createJob(
  status: "SUCCEEDED" | "FAILED",
  options: {
    verificationStatus?: "NOT_VERIFIED" | "PASSED" | "FAILED";
    errorCode?: string | null;
    type?: "MANUAL" | "SCHEDULED";
  } = {},
) {
  const job = await prisma.backupJob.create({
    data: {
      type: options.type ?? "MANUAL",
      status,
      requestedByUserId: adminId,
      startedAt: new Date(),
      finishedAt: new Date(),
      artifactName: `backup-${randomUUID()}.enc`,
      checksumSha256: "a".repeat(64),
      sizeBytes: 1024n,
      verificationStatus: options.verificationStatus ?? "NOT_VERIFIED",
      errorCode: options.errorCode ?? null,
    },
  });
  jobIds.push(job.id);
  return job;
}

async function createDrill(status: "PASSED" | "FAILED", jobId: string) {
  const drill = await prisma.backupRestoreDrill.create({
    data: {
      backupJobId: jobId,
      status,
      requestedByUserId: adminId,
      startedAt: new Date(),
      finishedAt: new Date(),
      result: status === "FAILED" ? "Isolated restoration drill failed safely." : "Passed.",
    },
  });
  drillIds.push(drill.id);
  return drill;
}

async function queue(input: Parameters<typeof queueBackupNotification>[1]) {
  return prisma.$transaction((tx) => queueBackupNotification(tx, input));
}

async function setSettings(overrides: Partial<BackupNotificationSettingsInput> = {}) {
  return updateBackupNotificationSettings(admin, {
    enabled: true,
    notifyOnSuccess: true,
    notifyOnFailure: true,
    notifyOnVerificationFailure: true,
    notifyOnStorageWarning: true,
    notifyOnRestoreDrill: true,
    cooldownMinutes: 60,
    recipientUserIds: [adminId],
    ...overrides,
  });
}

async function notificationFor(eventType: BackupNotificationEventType) {
  return prisma.backupNotification.findFirst({
    where: { eventType, recipientUserId: { in: userIds } },
    orderBy: { createdAt: "desc" },
  });
}

beforeAll(async () => {
  vi.stubEnv("BACKUP_AGENT_URL", "http://backup-agent.example.test");
  vi.stubEnv("BACKUP_AGENT_TOKEN", "backup-notification-integration-token");
  vi.stubGlobal("fetch", fetchMock);

  await createUser(adminId, "ADMIN", "ACTIVE");
  await createUser(secondAdminId, "ADMIN", "ACTIVE");
  await createUser(inactiveAdminId, "ADMIN", "INACTIVE");
  await createUser(facultyId, "FACULTY", "ACTIVE");
});

afterEach(async () => {
  await prisma.backupNotification.deleteMany({ where: { recipientUserId: { in: userIds } } });
  await prisma.notificationDeliveryEvent.deleteMany({
    where: { recipientEmail: { in: emails } },
  });
  await prisma.backupRestoreDrill.deleteMany({ where: { requestedByUserId: { in: userIds } } });
  await prisma.backupJob.deleteMany({ where: { requestedByUserId: { in: userIds } } });
  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: { in: userIds } },
        { action: { startsWith: "backup.notification" } },
        { action: { startsWith: "backup.schedule_missed" } },
      ],
    },
  });
  await prisma.backupNotificationSettings.deleteMany({ where: { id: "default" } });
  await prisma.backupSchedule.deleteMany({ where: { id: "default" } });
  await prisma.recipientSuppression.deleteMany({ where: { normalizedEmail: { in: emails } } });
  fetchMock.mockReset();
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("backup notification settings", () => {
  it("falls back to enabled defaults and all active Administrators", async () => {
    const configuration = await loadBackupNotificationConfiguration(prisma);
    expect(configuration.persisted).toBe(false);
    expect(configuration.enabled).toBe(true);
    expect(configuration.recipientUserIds).toEqual(
      expect.arrayContaining([adminId, secondAdminId]),
    );
    expect(configuration.recipientUserIds).not.toContain(inactiveAdminId);
    expect(configuration.recipientUserIds).not.toContain(facultyId);
  });

  it("persists settings, clamps cooldown, and audits the change", async () => {
    const settings = await setSettings({ cooldownMinutes: 1, recipientUserIds: [adminId] });
    expect(settings.cooldownMinutes).toBe(5);
    expect(await getBackupNotificationSettings(admin)).toMatchObject({
      enabled: true,
      recipientUserIds: [adminId],
      availableRecipients: expect.arrayContaining([
        expect.objectContaining({ id: adminId }),
        expect.objectContaining({ id: secondAdminId }),
      ]),
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "backup.notification_settings_updated", actorUserId: adminId },
    });
    expect(audit.contextJson).toMatchObject({ recipientCount: 1, cooldownMinutes: 5 });
  });

  it("denies settings access to non-Administrators", async () => {
    await expect(getBackupNotificationSettings(faculty)).rejects.toThrow();
    await expect(
      updateBackupNotificationSettings(faculty, {
        enabled: true,
        notifyOnSuccess: true,
        notifyOnFailure: true,
        notifyOnVerificationFailure: true,
        notifyOnStorageWarning: true,
        notifyOnRestoreDrill: true,
        cooldownMinutes: 60,
        recipientUserIds: [adminId],
      }),
    ).rejects.toThrow();
  });

  it("rejects non-Administrator recipients and enabled settings without recipients", async () => {
    await expect(setSettings({ recipientUserIds: [facultyId] })).rejects.toThrow(
      "active Administrators",
    );
    await expect(setSettings({ recipientUserIds: [] })).rejects.toThrow(
      "at least one active Administrator",
    );
  });
});

describe("backup notification queue", () => {
  it("queues one durable alert per authorized recipient and deduplicates repeats", async () => {
    await setSettings({ recipientUserIds: [adminId, secondAdminId] });
    const job = await createJob("SUCCEEDED");

    const first = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    const second = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });

    expect(first.queued).toBe(2);
    expect(second.queued).toBe(0);
    const rows = await prisma.backupNotification.findMany({
      where: { backupJobId: job.id },
      orderBy: { recipientUserId: "asc" },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]!.subject).toBe("HAU SOC Badging System – Backup Completed Successfully");
    expect(rows[0]!.payloadJson).toMatchObject({
      eventType: "BACKUP_SUCCEEDED",
      backupJobId: job.id,
      verificationStatus: "NOT_VERIFIED",
    });
    expect(
      await prisma.auditLog.count({
        where: {
          action: "backup.notification_queued",
          entityId: { in: rows.map((row) => row.id) },
        },
      }),
    ).toBe(2);
  });

  it("respects event toggles and disabled notifications", async () => {
    const job = await createJob("SUCCEEDED");
    await setSettings({ notifyOnSuccess: false });
    expect(await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id })).toEqual({
      queued: 0,
      notificationIds: [],
    });
    await setSettings({ enabled: false });
    expect(await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id })).toEqual({
      queued: 0,
      notificationIds: [],
    });
  });

  it("classifies insufficient storage and validates failure state", async () => {
    await setSettings();
    const classification = classifyBackupFailure(new Error("Insufficient backup storage"));
    expect(classification).toMatchObject({
      eventType: "INSUFFICIENT_STORAGE",
      errorCode: "INSUFFICIENT_STORAGE",
    });
    const failed = await createJob("FAILED", { errorCode: "INSUFFICIENT_STORAGE" });
    const succeeded = await createJob("SUCCEEDED");
    expect(
      await queue({ eventType: "INSUFFICIENT_STORAGE", backupJobId: failed.id }),
    ).toMatchObject({ queued: 1 });
    expect(
      await queue({ eventType: "INSUFFICIENT_STORAGE", backupJobId: succeeded.id }),
    ).toMatchObject({ queued: 0 });
    expect(await notificationFor("INSUFFICIENT_STORAGE")).toMatchObject({
      subject: "HAU SOC Badging System – Backup Failure Alert",
    });
  });

  it("queues verification and off-site failures only for valid job states", async () => {
    await setSettings();
    const verificationFailed = await createJob("SUCCEEDED", { verificationStatus: "FAILED" });
    const notVerified = await createJob("SUCCEEDED");
    expect(
      await queue({ eventType: "VERIFICATION_FAILED", backupJobId: verificationFailed.id }),
    ).toMatchObject({ queued: 1 });
    expect(
      await queue({ eventType: "VERIFICATION_FAILED", backupJobId: notVerified.id }),
    ).toMatchObject({ queued: 0 });

    const succeeded = await createJob("SUCCEEDED");
    const failed = await createJob("FAILED", { errorCode: "BACKUP_FAILED" });
    expect(
      await queue({ eventType: "OFFSITE_REPLICATION_FAILED", backupJobId: succeeded.id }),
    ).toMatchObject({ queued: 1 });
    expect(
      await queue({ eventType: "OFFSITE_REPLICATION_FAILED", backupJobId: failed.id }),
    ).toMatchObject({ queued: 0 });
  });

  it("queues isolated drill outcomes with safe details", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const passed = await createDrill("PASSED", job.id);
    const failed = await createDrill("FAILED", job.id);

    expect(
      await queue({ eventType: "RESTORE_DRILL_PASSED", backupDrillId: passed.id }),
    ).toMatchObject({ queued: 1 });
    expect(
      await queue({ eventType: "RESTORE_DRILL_FAILED", backupDrillId: failed.id }),
    ).toMatchObject({ queued: 1 });
    expect(await notificationFor("RESTORE_DRILL_PASSED")).toMatchObject({
      subject: "HAU SOC Badging System – Isolated Restore Drill Passed",
    });
    expect(await notificationFor("RESTORE_DRILL_FAILED")).toMatchObject({
      subject: "HAU SOC Badging System – Isolated Restore Drill Failed",
    });
    expect(await notificationFor("RESTORE_DRILL_FAILED")).toMatchObject({
      payloadJson: expect.objectContaining({
        failureReason: "The isolated restoration drill did not complete successfully.",
      }),
    });
  });

  it("queues missed schedules once per scheduled time", async () => {
    await setSettings();
    const scheduledFor = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const nextRunAt = new Date(Date.now() + 60 * 60 * 1000);
    expect(
      await queue({
        eventType: "SCHEDULE_MISSED",
        scheduledFor,
        nextRunAt,
        intervalHours: 24,
      }),
    ).toMatchObject({ queued: 1 });
    expect(
      await queue({
        eventType: "SCHEDULE_MISSED",
        scheduledFor,
        nextRunAt,
        intervalHours: 24,
      }),
    ).toMatchObject({ queued: 0 });
    expect(
      await queue({
        eventType: "SCHEDULE_MISSED",
        scheduledFor: new Date(scheduledFor.getTime() - 86_400_000),
        nextRunAt,
        intervalHours: 24,
      }),
    ).toMatchObject({ queued: 1 });
  });
});

describe("backup notification worker", () => {
  it("sends a queued alert and records SMTP acceptance", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    const smtp = smtpMock();

    const result = await processBackupNotifications(
      prisma,
      smtp as unknown as SmtpTransport,
      workerConfig,
      new Date(),
    );

    expect(result.processed).toBe(1);
    const row = await prisma.backupNotification.findUniqueOrThrow({
      where: { id: queued.notificationIds[0]! },
    });
    expect(row).toMatchObject({
      status: "SENT",
      providerStatus: "ACCEPTED",
      attemptCount: 1,
      safeDiagnosticCode: null,
    });
    expect(row.sentAt).not.toBeNull();
    expect(smtp.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: emails[0],
        email: expect.objectContaining({ subject: row.subject }),
      }),
    );
    expect(
      await prisma.auditLog.count({
        where: { action: "backup.notification_sent", entityId: row.id },
      }),
    ).toBe(1);
  });

  it("schedules a retry for transient SMTP failures", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    const smtp = { send: vi.fn(async () => Promise.reject(new Error("temporary SMTP failure"))) };
    const now = new Date();

    const result = await processBackupNotifications(
      prisma,
      smtp as unknown as SmtpTransport,
      workerConfig,
      now,
    );

    expect(result.mailStatus).toBe("degraded");
    const row = await prisma.backupNotification.findUniqueOrThrow({
      where: { id: queued.notificationIds[0]! },
    });
    expect(row.status).toBe("RETRY_SCHEDULED");
    expect(row.attemptCount).toBe(1);
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(now.getTime());
    expect(row.safeDiagnosticCode).toBe("SMTP_DELIVERY_FAILED");
    expect(
      await prisma.auditLog.count({
        where: { action: "backup.notification_retry_scheduled", entityId: row.id },
      }),
    ).toBe(1);
  });

  it("recovers an expired processing claim", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    const expired = new Date(Date.now() - 60_000);
    await prisma.backupNotification.update({
      where: { id: queued.notificationIds[0]! },
      data: {
        status: "PROCESSING",
        claimToken: "expired-claim",
        claimExpiresAt: expired,
      },
    });
    const smtp = smtpMock();

    await processBackupNotifications(
      prisma,
      smtp as unknown as SmtpTransport,
      workerConfig,
      new Date(),
    );

    expect(
      await prisma.backupNotification.findUniqueOrThrow({
        where: { id: queued.notificationIds[0]! },
      }),
    ).toMatchObject({ status: "SENT", providerStatus: "ACCEPTED" });
  });

  it("revalidates recipient authorization and settings before sending", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    await prisma.user.update({ where: { id: adminId }, data: { status: "INACTIVE" } });
    const smtp = smtpMock();

    await processBackupNotifications(
      prisma,
      smtp as unknown as SmtpTransport,
      workerConfig,
      new Date(),
    );

    expect(smtp.send).not.toHaveBeenCalled();
    expect(
      await prisma.backupNotification.findUniqueOrThrow({
        where: { id: queued.notificationIds[0]! },
      }),
    ).toMatchObject({
      status: "FAILED",
      safeDiagnosticCode: "RECIPIENT_NOT_AUTHORIZED",
    });
    await prisma.user.update({ where: { id: adminId }, data: { status: "ACTIVE" } });
  });

  it("does not send when notifications were disabled after queueing", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    await setSettings({ enabled: false });
    const smtp = smtpMock();

    await processBackupNotifications(
      prisma,
      smtp as unknown as SmtpTransport,
      workerConfig,
      new Date(),
    );

    expect(smtp.send).not.toHaveBeenCalled();
    expect(
      await prisma.backupNotification.findUniqueOrThrow({
        where: { id: queued.notificationIds[0]! },
      }),
    ).toMatchObject({ status: "FAILED", safeDiagnosticCode: "NOTIFICATION_DISABLED" });
  });

  it("does not send to suppressed recipients", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    await prisma.recipientSuppression.create({
      data: {
        normalizedEmail: adminEmail,
        recipientEmail: adminEmail,
        reason: "HARD_BOUNCE",
        suppressedAt: new Date(),
      },
    });
    const smtp = smtpMock();

    await processBackupNotifications(
      prisma,
      smtp as unknown as SmtpTransport,
      workerConfig,
      new Date(),
    );

    expect(smtp.send).not.toHaveBeenCalled();
    expect(
      await prisma.backupNotification.findUniqueOrThrow({
        where: { id: queued.notificationIds[0]! },
      }),
    ).toMatchObject({ status: "FAILED", safeDiagnosticCode: "RECIPIENT_SUPPRESSED" });
  });
});

describe("backup notification visibility", () => {
  it("lists masked alerts and allows an Administrator to retry a failed alert", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    await prisma.backupNotification.update({
      where: { id: queued.notificationIds[0]! },
      data: { status: "FAILED", attemptCount: 1 },
    });

    const listed = await listBackupNotifications(admin);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id: queued.notificationIds[0]!,
      maskedRecipientEmail: expect.not.stringContaining(adminEmail),
      canRetry: true,
    });
    await expect(listBackupNotifications(faculty)).rejects.toThrow();

    expect(await retryBackupNotification(admin, queued.notificationIds[0]!)).toEqual({
      alreadyQueued: false,
    });
    expect(await retryBackupNotification(admin, queued.notificationIds[0]!)).toEqual({
      alreadyQueued: true,
    });
    await prisma.backupNotification.update({
      where: { id: queued.notificationIds[0]! },
      data: { status: "SENT" },
    });
    await expect(retryBackupNotification(admin, queued.notificationIds[0]!)).rejects.toThrow();
  });

  it("correlates provider events with backup notifications", async () => {
    await setSettings();
    const job = await createJob("SUCCEEDED");
    const queued = await queue({ eventType: "BACKUP_SUCCEEDED", backupJobId: job.id });
    const messageId = `<backup-provider-${randomUUID()}@example.test>`;
    await prisma.backupNotification.update({
      where: { id: queued.notificationIds[0]! },
      data: {
        status: "SENT",
        sentAt: new Date(),
        smtpAcceptedAt: new Date(),
        providerStatus: "ACCEPTED",
        providerMessageId: messageId,
      },
    });

    const result = await processBrevoDeliveryEvent(prisma, {
      id: `event-${randomUUID()}`,
      event: "delivered",
      email: emails[0],
      "message-id": messageId,
      date: new Date().toISOString(),
    });

    expect(result.status).toBe("APPLIED");
    expect(
      await prisma.backupNotification.findUniqueOrThrow({
        where: { id: queued.notificationIds[0]! },
      }),
    ).toMatchObject({ providerStatus: "DELIVERED" });
    const event = await prisma.notificationDeliveryEvent.findFirstOrThrow({
      where: { backupNotificationId: queued.notificationIds[0]! },
    });
    expect(event).toMatchObject({ eventType: "DELIVERED", applied: true });
  });
});

describe("scheduled backup worker notifications", () => {
  it("queues a success alert after a scheduled backup succeeds", async () => {
    await setSettings();
    await prisma.backupSchedule.create({
      data: {
        id: "default",
        enabled: true,
        intervalHours: 24,
        retentionDays: 30,
        nextRunAt: new Date(Date.now() - 60_000),
        updatedByUserId: adminId,
      },
    });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          artifactName: `scheduled-${suffix}.enc`,
          checksumSha256: "b".repeat(64),
          sizeBytes: 2048,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const result = await processBackupSchedule(prisma, new Date());
    expect(result.processed).toBe(1);
    const job = await prisma.backupJob.findFirstOrThrow({
      where: { type: "SCHEDULED", requestedByUserId: adminId },
    });
    expect(job.status).toBe("SUCCEEDED");
    expect(await notificationFor("BACKUP_SUCCEEDED")).toMatchObject({
      backupJobId: job.id,
      status: "PENDING",
    });
  });

  it("classifies a scheduled storage failure and queues the storage alert", async () => {
    await setSettings();
    await prisma.backupSchedule.create({
      data: {
        id: "default",
        enabled: true,
        intervalHours: 24,
        retentionDays: 30,
        nextRunAt: new Date(Date.now() - 60_000),
        updatedByUserId: adminId,
      },
    });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "Insufficient backup storage capacity" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
    );

    await processBackupSchedule(prisma, new Date());

    const job = await prisma.backupJob.findFirstOrThrow({
      where: { type: "SCHEDULED", requestedByUserId: adminId },
    });
    expect(job).toMatchObject({ status: "FAILED", errorCode: "INSUFFICIENT_STORAGE" });
    expect(await notificationFor("INSUFFICIENT_STORAGE")).toMatchObject({
      backupJobId: job.id,
      status: "PENDING",
    });
  });

  it("queues a missed-schedule alert and advances the schedule", async () => {
    await setSettings();
    const now = new Date();
    const scheduledFor = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    await prisma.backupSchedule.create({
      data: {
        id: "default",
        enabled: true,
        intervalHours: 24,
        retentionDays: 30,
        nextRunAt: scheduledFor,
        updatedByUserId: adminId,
      },
    });

    await processBackupSchedule(prisma, now);

    expect(
      await prisma.backupJob.count({ where: { type: "SCHEDULED", requestedByUserId: adminId } }),
    ).toBe(0);
    expect(await notificationFor("SCHEDULE_MISSED")).toMatchObject({
      status: "PENDING",
      payloadJson: expect.objectContaining({
        scheduledFor: scheduledFor.toISOString(),
      }),
    });
    const schedule = await prisma.backupSchedule.findUniqueOrThrow({ where: { id: "default" } });
    expect(schedule.nextRunAt?.getTime()).toBeGreaterThan(now.getTime());
    expect(
      await prisma.auditLog.count({
        where: { action: "backup.schedule_missed", actorUserId: adminId },
      }),
    ).toBe(1);
  });
});

describe("backup notification failure classification", () => {
  it("returns a generic safe classification for unknown failures", () => {
    const classification = classifyBackupFailure(new Error("secret internal path /srv/db"));
    expect(classification).toEqual({
      eventType: "BACKUP_FAILED",
      errorCode: "BACKUP_FAILED",
      failureReason: "The backup operation did not complete successfully.",
      recommendedAction:
        "Review the backup job and agent logs, correct the cause, and run a new backup.",
    });
    expect(JSON.stringify(classification)).not.toContain("/srv/db");
  });
});
