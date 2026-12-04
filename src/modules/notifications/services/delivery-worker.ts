import type { NotificationDelivery, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

import {
  AchievementSnapshotSchema,
  RecipientSnapshotSchema,
} from "@/modules/issuance/services/snapshot-schemas";
import { readStoredFile } from "@/platform/storage/local-storage-core";

import { renderIssuedEmail } from "../templates/issued-email";
import { renderRevokedEmail } from "../templates/revoked-email";
import { safePublicUrl } from "../templates/template-utils";
import type { EmailInlineAttachment } from "../templates/template-utils";
import {
  markControlledAccepted,
  markControlledFailure,
  reconcileControlledSubmissions,
  reserveControlledSubmission,
} from "./controlled-acceptance-service";
import type { EmailRecipientPolicy } from "@/config/env";

import { isDeliveryRecipientAllowed } from "./recipient-policy";
import { isRecipientSuppressed } from "./recipient-suppression-core";
import { processEnrollmentNotifications } from "./enrollment-notification-service";
import { processMonitoringReminders } from "@/modules/monitoring/services/monitoring-reminder-worker";
import { processFacultyNotifications } from "@/modules/faculty/services/faculty-notification-worker";
import { processFacultySuspensionExpirations } from "@/modules/faculty/services/faculty-suspension-expiration-service";
import { processBackupSchedule } from "@/modules/backup/services/backup-worker";
import { processBackupNotifications } from "@/modules/backup/services/backup-notification-worker";
import { calculateNextAttempt, classifySmtpFailure } from "./retry-policy";
import type { SmtpTransport } from "./smtp-client";

export type DeliveryWorkerConfig = {
  batchSize: number;
  claimLeaseSeconds: number;
  maxAttempts: number;
  retryBaseDelaySeconds: number;
  deliveryChannel: "mailpit" | "brevo";
  recipientPolicy: EmailRecipientPolicy;
  externalEnabled: boolean;
  controlledAcceptanceOnly: boolean;
  allowlist: string[];
};

export async function claimDueDeliveries(
  prisma: PrismaClient,
  config: DeliveryWorkerConfig,
  now = new Date(),
): Promise<NotificationDelivery[]> {
  const candidates = await prisma.notificationDelivery.findMany({
    where: {
      deliveryChannel: config.deliveryChannel,
      OR: [
        { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
        { status: "PROCESSING", claimExpiresAt: { lte: now } },
      ],
    },
    orderBy: { nextAttemptAt: "asc" },
    take: config.batchSize,
  });
  const claimed: NotificationDelivery[] = [];
  for (const candidate of candidates) {
    const claimToken = randomUUID();
    const claimExpiresAt = new Date(now.getTime() + config.claimLeaseSeconds * 1000);
    const result = await prisma.notificationDelivery.updateMany({
      where: {
        id: candidate.id,
        OR: [
          { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
          { status: "PROCESSING", claimExpiresAt: { lte: now } },
        ],
      },
      data: { status: "PROCESSING", claimToken, claimExpiresAt },
    });
    if (result.count === 1) {
      const row = await prisma.notificationDelivery.findUnique({ where: { id: candidate.id } });
      if (row) claimed.push(row);
    }
  }
  return claimed;
}

const badgeImageCid = "badge-artwork@socbadging.hausoc.org";
const badgeImageContentTypes = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;
type BadgeImageExtension = keyof typeof badgeImageContentTypes;

function badgeImageStorageKey(
  imageValue: string | null,
  verificationValue: string,
): { key: string; extension: BadgeImageExtension } | null {
  const safeImageValue = safePublicUrl(imageValue ?? undefined);
  if (!safeImageValue) return null;
  try {
    const imageUrl = new URL(safeImageValue);
    const verificationUrl = new URL(verificationValue);
    if (
      imageUrl.origin !== verificationUrl.origin ||
      imageUrl.username ||
      imageUrl.password ||
      imageUrl.search ||
      imageUrl.hash
    ) {
      return null;
    }
    const prefix = "/api/media/";
    if (!imageUrl.pathname.startsWith(prefix)) return null;
    const segments = imageUrl.pathname.slice(prefix.length).split("/");
    const encodedFilename = segments[1];
    if (segments.length !== 2 || segments[0] !== "badges" || !encodedFilename) return null;
    const filename = decodeURIComponent(encodedFilename);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpe?g|png|webp)$/i.test(filename)) return null;
    const extension = filename.split(".").pop()?.toLowerCase() as BadgeImageExtension;
    return { key: `badges/${filename}`, extension };
  } catch {
    return null;
  }
}

async function loadInlineBadgeImage(
  imageValue: string | null,
  verificationValue: string,
): Promise<EmailInlineAttachment | null> {
  const source = badgeImageStorageKey(imageValue, verificationValue);
  if (!source) return null;
  try {
    const content = await readStoredFile(source.key);
    if (!content.byteLength || content.byteLength > 2 * 1024 * 1024) return null;
    return {
      filename: `badge-artwork.${source.extension === "jpeg" ? "jpg" : source.extension}`,
      content,
      contentType: badgeImageContentTypes[source.extension],
      cid: badgeImageCid,
      contentDisposition: "inline",
    };
  } catch {
    return null;
  }
}

async function renderDeliveryEmail(prisma: PrismaClient, delivery: NotificationDelivery) {
  let recipientDisplayName: string | undefined;
  let achievementDescription: string | undefined;
  try {
    const issuance = await prisma.badgeIssuance.findUnique({
      where: { id: delivery.issuanceId },
      select: { recipientSnapshotJson: true, achievementSnapshotJson: true },
    });
    if (issuance) {
      const recipient = RecipientSnapshotSchema.safeParse(issuance.recipientSnapshotJson);
      const achievement = AchievementSnapshotSchema.safeParse(issuance.achievementSnapshotJson);
      if (recipient.success) recipientDisplayName = recipient.data.displayName;
      if (achievement.success) achievementDescription = achievement.data.description;
    }
  } catch {
    // Historical/malformed snapshots fall back to the stored delivery fields.
  }
  const inlineBadgeImage =
    delivery.type === "BADGE_ISSUED"
      ? await loadInlineBadgeImage(delivery.badgeImageUrl, delivery.verificationUrl)
      : null;
  const templateInput = {
    recipientFirstName: delivery.recipientFirstName,
    ...(recipientDisplayName ? { recipientDisplayName } : {}),
    ...(achievementDescription ? { achievementDescription } : {}),
    badgeName: delivery.badgeName,
    ...(delivery.badgeImageUrl ? { badgeImageUrl: delivery.badgeImageUrl } : {}),
    issuerName: delivery.issuerName,
    verificationUrl: delivery.verificationUrl,
    occurredAt: delivery.occurredAt,
    ...(delivery.expiresAt ? { expiresAt: delivery.expiresAt } : {}),
    ...(delivery.supportContact ? { supportContact: delivery.supportContact } : {}),
  };
  const email =
    delivery.type === "BADGE_ISSUED"
      ? renderIssuedEmail(templateInput, inlineBadgeImage?.cid)
      : renderRevokedEmail(templateInput);
  return inlineBadgeImage ? { ...email, attachments: [inlineBadgeImage] } : email;
}

async function failClaimed(
  prisma: PrismaClient,
  delivery: NotificationDelivery,
  safeDiagnosticCode: string,
  lastErrorCategory = "PERMANENT",
): Promise<"degraded"> {
  await prisma.notificationDelivery.updateMany({
    where: { id: delivery.id, status: "PROCESSING", claimToken: delivery.claimToken },
    data: {
      status: "FAILED",
      attemptCount: { increment: 1 },
      claimToken: null,
      claimExpiresAt: null,
      lastErrorCategory,
      safeDiagnosticCode,
    },
  });
  return "degraded";
}

async function startDeliveryAttempt(
  prisma: PrismaClient,
  delivery: NotificationDelivery,
  now: Date,
) {
  return prisma.notificationDeliveryAttempt.create({
    data: {
      notificationDeliveryId: delivery.id,
      attemptNumber: delivery.attemptCount + 1,
      deliveryChannel: delivery.deliveryChannel,
      outcome: "STARTED",
      startedAt: now,
    },
  });
}

async function completeDeliveryAttempt(
  prisma: PrismaClient,
  attemptId: string,
  outcome: "ACCEPTED" | "REJECTED" | "OUTCOME_UNKNOWN",
  input: {
    providerMessageId?: string;
    safeDiagnosticCode?: string;
    errorCategory?: string;
    now: Date;
  },
) {
  await prisma.notificationDeliveryAttempt.updateMany({
    where: { id: attemptId, outcome: "STARTED" },
    data: {
      outcome,
      completedAt: input.now,
      ...(input.providerMessageId
        ? { providerMessageId: input.providerMessageId.slice(0, 191) }
        : {}),
      ...(input.safeDiagnosticCode
        ? { safeDiagnosticCode: input.safeDiagnosticCode.slice(0, 100) }
        : {}),
      ...(input.errorCategory ? { errorCategory: input.errorCategory.slice(0, 50) } : {}),
    },
  });
}

export async function deliverClaimed(
  prisma: PrismaClient,
  smtp: SmtpTransport,
  delivery: NotificationDelivery,
  config: DeliveryWorkerConfig,
  now = new Date(),
): Promise<"ready" | "degraded"> {
  if (!delivery.claimToken) return "degraded";
  if (await isRecipientSuppressed(prisma, delivery.recipientEmail)) {
    return failClaimed(prisma, delivery, "RECIPIENT_SUPPRESSED", "SUPPRESSED");
  }
  if (
    !(await isDeliveryRecipientAllowed(
      prisma,
      {
        issuanceId: delivery.issuanceId,
        type: delivery.type,
        recipientEmail: delivery.recipientEmail,
      },
      config.recipientPolicy,
      config.allowlist,
    ))
  ) {
    return failClaimed(prisma, delivery, "RECIPIENT_NOT_AUTHORIZED", "PERMANENT");
  }
  if (delivery.deliveryChannel === "brevo" && !config.externalEnabled) {
    return failClaimed(prisma, delivery, "EXTERNAL_EMAIL_DISABLED", "PERMANENT");
  }

  const controlledAttempt =
    delivery.deliveryChannel === "brevo"
      ? await prisma.smtpSubmissionAttempt.findUnique({
          where: { notificationDeliveryId: delivery.id },
        })
      : null;
  if (
    delivery.deliveryChannel === "brevo" &&
    !controlledAttempt &&
    config.controlledAcceptanceOnly
  ) {
    return failClaimed(prisma, delivery, "CONTROLLED_ACCEPTANCE_REQUIRED");
  }

  const email = await renderDeliveryEmail(prisma, delivery);

  if (controlledAttempt) {
    if (await isRecipientSuppressed(prisma, delivery.recipientEmail)) {
      return failClaimed(prisma, delivery, "RECIPIENT_SUPPRESSED", "SUPPRESSED");
    }
    const reservation = await reserveControlledSubmission(prisma, delivery, now);
    if (reservation.status !== "RESERVED") {
      return failClaimed(prisma, delivery, "CONTROLLED_SUBMISSION_CONSUMED");
    }
    const attempt = await startDeliveryAttempt(prisma, delivery, now);
    let result: { messageId?: string };
    try {
      result = await smtp.send({ to: delivery.recipientEmail, email });
    } catch (error) {
      const kind = classifySmtpFailure(error);
      const state = kind === "TRANSIENT" ? "OUTCOME_UNKNOWN" : "REJECTED";
      const code = String((error as { code?: unknown }).code ?? "SMTP_ERROR").slice(0, 100);
      await markControlledFailure(prisma, {
        attemptId: reservation.attemptId,
        attemptToken: reservation.attemptToken,
        deliveryId: delivery.id,
        claimToken: delivery.claimToken,
        state,
        errorCategory: kind,
        errorCode: code,
        now,
      });
      await completeDeliveryAttempt(prisma, attempt.id, state, {
        safeDiagnosticCode: code,
        errorCategory: kind,
        now,
      });
      return "degraded";
    }
    try {
      const finalized = await markControlledAccepted(prisma, {
        attemptId: reservation.attemptId,
        attemptToken: reservation.attemptToken,
        deliveryId: delivery.id,
        claimToken: delivery.claimToken,
        providerMessageId: result.messageId,
        now,
      });
      await completeDeliveryAttempt(prisma, attempt.id, "ACCEPTED", {
        providerMessageId: result.messageId,
        now,
      });
      return finalized ? "ready" : "degraded";
    } catch {
      return "degraded";
    }
  }

  if (await isRecipientSuppressed(prisma, delivery.recipientEmail)) {
    return failClaimed(prisma, delivery, "RECIPIENT_SUPPRESSED", "SUPPRESSED");
  }
  const attempt = await startDeliveryAttempt(prisma, delivery, now);
  let result: { messageId?: string };
  try {
    result = await smtp.send({ to: delivery.recipientEmail, email });
  } catch (error) {
    const attemptCount = delivery.attemptCount + 1;
    const kind = classifySmtpFailure(error);
    const retry = kind === "TRANSIENT" && attemptCount < config.maxAttempts;
    const code = String((error as { code?: unknown }).code ?? "SMTP_ERROR").slice(0, 100);
    await completeDeliveryAttempt(
      prisma,
      attempt.id,
      kind === "TRANSIENT" ? "OUTCOME_UNKNOWN" : "REJECTED",
      { safeDiagnosticCode: code, errorCategory: kind, now },
    );
    await prisma.notificationDelivery.updateMany({
      where: { id: delivery.id, status: "PROCESSING", claimToken: delivery.claimToken },
      data: {
        status: retry ? "RETRY_SCHEDULED" : "FAILED",
        attemptCount,
        nextAttemptAt: retry
          ? calculateNextAttempt(now, attemptCount, config.retryBaseDelaySeconds, 86_400)
          : delivery.nextAttemptAt,
        claimToken: null,
        claimExpiresAt: null,
        lastErrorCategory: kind,
        safeDiagnosticCode: code,
      },
    });
    return "degraded";
  }
  try {
    await completeDeliveryAttempt(prisma, attempt.id, "ACCEPTED", {
      providerMessageId: result.messageId,
      now,
    });
    await prisma.notificationDelivery.updateMany({
      where: { id: delivery.id, status: "PROCESSING", claimToken: delivery.claimToken },
      data: {
        status: "SENT",
        sentAt: now,
        smtpAcceptedAt: now,
        attemptCount: { increment: 1 },
        claimToken: null,
        claimExpiresAt: null,
        lastErrorCategory: null,
        safeDiagnosticCode: null,
        providerMessageId: result.messageId?.slice(0, 191),
      },
    });
    return "ready";
  } catch {
    return "degraded";
  }
}

export async function runDeliveryCycle(
  prisma: PrismaClient,
  smtp: SmtpTransport,
  config: DeliveryWorkerConfig,
): Promise<{ processed: number; mailStatus: "ready" | "degraded" }> {
  await reconcileControlledSubmissions(prisma);
  const claimed = await claimDueDeliveries(prisma, config);
  let mailStatus: "ready" | "degraded" = "ready";
  for (const delivery of claimed) {
    if ((await deliverClaimed(prisma, smtp, delivery, config)) === "degraded") {
      mailStatus = "degraded";
    }
  }
  let enrollmentProcessed = 0;
  if (prisma.enrollmentNotification) {
    const enrollment = await processEnrollmentNotifications(prisma, smtp, config);
    enrollmentProcessed = enrollment.processed;
    if (enrollment.mailStatus === "degraded") mailStatus = "degraded";
  }
  let reminderProcessed = 0;
  if (prisma.monitoringReminder) {
    const reminders = await processMonitoringReminders(prisma, smtp, config);
    reminderProcessed = reminders.processed;
    if (reminders.mailStatus === "degraded") mailStatus = "degraded";
  }
  let expiredSuspensions = 0;
  if (prisma.facultySuspensionHistory) {
    const expiration = await processFacultySuspensionExpirations(prisma);
    expiredSuspensions = expiration.processed;
  }
  let facultyProcessed = 0;
  if (prisma.facultyNotification) {
    const faculty = await processFacultyNotifications(prisma, smtp, config);
    facultyProcessed = faculty.processed;
    if (faculty.mailStatus === "degraded") mailStatus = "degraded";
  }
  try {
    await processBackupSchedule(prisma);
  } catch {
    // Backup schedule failures are audited by the backup worker when possible.
  }
  let backupProcessed = 0;
  if (prisma.backupNotification) {
    const backup = await processBackupNotifications(prisma, smtp, config);
    backupProcessed = backup.processed;
    if (backup.mailStatus === "degraded") mailStatus = "degraded";
  }
  return {
    processed:
      claimed.length +
      enrollmentProcessed +
      reminderProcessed +
      expiredSuspensions +
      facultyProcessed +
      backupProcessed,
    mailStatus,
  };
}
