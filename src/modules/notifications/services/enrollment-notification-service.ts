import "server-only";

import { Prisma, type PrismaClient } from "@prisma/client";

import { getServerEnv } from "@/config/env";

import { calculateNextAttempt, classifySmtpFailure } from "./retry-policy";
import type { DeliveryWorkerConfig } from "./delivery-worker";
import type { SmtpTransport } from "./smtp-client";
import { isRecipientSuppressed } from "./recipient-suppression-core";
import { isRecipientAllowedByPolicy } from "@/config/env";
import { getPublicSystemSettings } from "@/modules/settings/services/system-settings-service";
import { renderEnrollmentEmail } from "../templates/enrollment-email";
import { createHash, randomBytes } from "node:crypto";

export type EnrollmentNotificationKind = "WELCOME" | "REMOVED";

type QueueInput = {
  studentId: string;
  classId: string;
  eventAt: Date;
  actorUserId: string;
};

function portalUrl() {
  return new URL("/student/login", getServerEnv().APP_URL).toString();
}

function dedupeKey(kind: EnrollmentNotificationKind, input: QueueInput) {
  return `enrollment:${kind}:${input.classId}:${input.studentId}:${input.eventAt.toISOString()}`;
}

export async function queueEnrollmentNotification(
  tx: Prisma.TransactionClient,
  kind: EnrollmentNotificationKind,
  input: QueueInput,
) {
  const [student, classRecord] = await Promise.all([
    tx.student.findUnique({
      where: { id: input.studentId },
      select: { id: true, studentNumber: true, firstName: true, email: true },
    }),
    tx.class.findUnique({
      where: { id: input.classId },
      select: {
        id: true,
        courseCode: true,
        title: true,
        section: true,
        term: true,
        academicYear: true,
        owner: { select: { name: true } },
      },
    }),
  ]);
  if (!student || !classRecord) return null;
  try {
    const notification = await tx.enrollmentNotification.create({
      data: {
        studentId: student.id,
        classId: classRecord.id,
        type: kind === "WELCOME" ? "STUDENT_WELCOME" : "STUDENT_REMOVED",
        dedupeKey: dedupeKey(kind, input),
        recipientEmail: student.email,
        recipientFirstName: student.firstName,
        studentNumber: student.studentNumber,
        courseCode: classRecord.courseCode,
        classTitle: classRecord.title,
        section: classRecord.section,
        term: classRecord.term,
        academicYear: classRecord.academicYear,
        facultyName: classRecord.owner.name,
        effectiveAt: input.eventAt,
        portalUrl: portalUrl(),
        queuedByUserId: input.actorUserId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: "student.enrollment_notification_queued",
        entityType: "EnrollmentNotification",
        entityId: notification.id,
        contextJson: {
          studentId: student.id,
          classId: classRecord.id,
          type: notification.type,
        },
      },
    });
    return notification;
  } catch (error) {
    if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
      return null;
    }
    throw error;
  }
}

export function queueEnrollmentWelcome(tx: Prisma.TransactionClient, input: QueueInput) {
  return queueEnrollmentNotification(tx, "WELCOME", input);
}

export function queueEnrollmentRemoval(tx: Prisma.TransactionClient, input: QueueInput) {
  return queueEnrollmentNotification(tx, "REMOVED", input);
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function createToken() {
  return randomBytes(32).toString("base64url");
}

async function failNotification(
  prisma: PrismaClient,
  id: string,
  safeDiagnosticCode: string,
  category: string,
  now: Date,
) {
  await prisma.enrollmentNotification.updateMany({
    where: { id, status: "PROCESSING" },
    data: {
      status: "FAILED",
      attemptCount: { increment: 1 },
      claimToken: null,
      claimExpiresAt: null,
      safeDiagnosticCode,
      lastErrorCategory: category,
    },
  });
  await prisma.auditLog.create({
    data: {
      action: "student.enrollment_notification_failed",
      entityType: "EnrollmentNotification",
      entityId: id,
      contextJson: { safeDiagnosticCode, category, at: now.toISOString() },
    },
  });
}

async function retryNotification(
  prisma: PrismaClient,
  row: { id: string; attemptCount: number },
  config: DeliveryWorkerConfig,
  errorCategory: string,
  now: Date,
) {
  const attemptCount = row.attemptCount + 1;
  if (attemptCount >= config.maxAttempts) {
    await prisma.enrollmentNotification.updateMany({
      where: { id: row.id, status: "PROCESSING" },
      data: {
        status: "FAILED",
        attemptCount,
        claimToken: null,
        claimExpiresAt: null,
        lastErrorCategory: errorCategory,
      },
    });
    return;
  }
  await prisma.enrollmentNotification.updateMany({
    where: { id: row.id, status: "PROCESSING" },
    data: {
      status: "RETRY_SCHEDULED",
      attemptCount,
      claimToken: null,
      claimExpiresAt: null,
      lastErrorCategory: errorCategory,
      nextAttemptAt: calculateNextAttempt(now, attemptCount, config.retryBaseDelaySeconds, 3600),
    },
  });
}

async function deliverEnrollmentNotification(
  prisma: PrismaClient,
  smtp: SmtpTransport,
  row: Awaited<ReturnType<PrismaClient["enrollmentNotification"]["findFirstOrThrow"]>>,
  config: DeliveryWorkerConfig,
  now: Date,
): Promise<"ready" | "degraded"> {
  if (!row.claimToken) return "degraded";
  if (await isRecipientSuppressed(prisma, row.recipientEmail)) {
    await failNotification(prisma, row.id, "RECIPIENT_SUPPRESSED", "SUPPRESSED", now);
    return "degraded";
  }
  if (!isRecipientAllowedByPolicy(config.recipientPolicy, row.recipientEmail, config.allowlist)) {
    await failNotification(prisma, row.id, "RECIPIENT_NOT_AUTHORIZED", "PERMANENT", now);
    return "degraded";
  }
  if (config.deliveryChannel === "brevo" && !config.externalEnabled) {
    await failNotification(prisma, row.id, "EXTERNAL_EMAIL_DISABLED", "PERMANENT", now);
    return "degraded";
  }
  if (config.deliveryChannel === "brevo" && config.controlledAcceptanceOnly) {
    await failNotification(prisma, row.id, "CONTROLLED_ACCEPTANCE_REQUIRED", "PERMANENT", now);
    return "degraded";
  }

  let activationUrl: string | undefined;
  let activationExpiresAt: Date | undefined;
  const student = await prisma.student.findUnique({
    where: { id: row.studentId },
    select: {
      id: true,
      email: true,
      account: { select: { userId: true, user: { select: { status: true } } } },
    },
  });
  if (!student) {
    await failNotification(prisma, row.id, "STUDENT_NOT_FOUND", "PERMANENT", now);
    return "degraded";
  }
  if (row.type === "STUDENT_WELCOME" && !student.account) {
    const existingUser = await prisma.user.findUnique({
      where: { normalizedEmail: row.recipientEmail.trim().toLowerCase() },
      select: { id: true, role: true },
    });
    if (existingUser) {
      await failNotification(prisma, row.id, "ACCOUNT_CONFLICT_REVIEW_REQUIRED", "PERMANENT", now);
      return "degraded";
    }
    const token = createToken();
    activationExpiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    await prisma.$transaction(async (tx) => {
      await tx.studentToken.updateMany({
        where: { studentId: student.id, type: "ACTIVATION", usedAt: null },
        data: { usedAt: now },
      });
      await tx.studentToken.create({
        data: {
          studentId: student.id,
          type: "ACTIVATION",
          tokenHash: hashToken(token),
          expiresAt: activationExpiresAt!,
          createdByUserId: row.queuedByUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          action: "student.enrollment_activation_created",
          entityType: "EnrollmentNotification",
          entityId: row.id,
          contextJson: { studentId: student.id, classId: row.classId },
        },
      });
    });
    activationUrl = new URL(
      `/student/activate/${encodeURIComponent(token)}`,
      getServerEnv().APP_URL,
    ).toString();
  } else if (student.account && student.account.user.status !== "ACTIVE") {
    await failNotification(prisma, row.id, "ACCOUNT_NOT_ACTIVE", "PERMANENT", now);
    return "degraded";
  }

  let supportContact: string | null = null;
  try {
    supportContact = (await getPublicSystemSettings()).supportContact;
  } catch {
    supportContact = null;
  }
  const email = renderEnrollmentEmail({
    kind: row.type === "STUDENT_WELCOME" ? "WELCOME" : "REMOVED",
    firstName: row.recipientFirstName,
    studentNumber: row.studentNumber,
    courseCode: row.courseCode,
    classTitle: row.classTitle,
    section: row.section,
    term: row.term,
    academicYear: row.academicYear,
    facultyName: row.facultyName,
    effectiveAt: row.effectiveAt,
    portalUrl: row.portalUrl,
    ...(activationUrl ? { activationUrl } : {}),
    ...(activationExpiresAt ? { activationExpiresAt } : {}),
    ...(supportContact ? { supportContact } : {}),
  });

  try {
    const result = await smtp.send({ to: row.recipientEmail, email });
    await prisma.enrollmentNotification.updateMany({
      where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
      data: {
        status: "SENT",
        attemptCount: { increment: 1 },
        claimToken: null,
        claimExpiresAt: null,
        sentAt: now,
        providerStatus: "ACCEPTED",
        providerMessageId: result.messageId?.slice(0, 191) ?? null,
      },
    });
    await prisma.auditLog.create({
      data: {
        action: "student.enrollment_notification_sent",
        entityType: "EnrollmentNotification",
        entityId: row.id,
        contextJson: { type: row.type, classId: row.classId, studentId: row.studentId },
      },
    });
    return "ready";
  } catch (error) {
    const category = classifySmtpFailure(error) === "PERMANENT" ? "PERMANENT" : "TRANSIENT";
    await retryNotification(prisma, row, config, category, now);
    return "degraded";
  }
}

export async function processEnrollmentNotifications(
  prisma: PrismaClient,
  smtp: SmtpTransport,
  config: DeliveryWorkerConfig,
  now = new Date(),
): Promise<{ processed: number; mailStatus: "ready" | "degraded" }> {
  const candidates = await prisma.enrollmentNotification.findMany({
    where: {
      OR: [
        { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
        { status: "PROCESSING", claimExpiresAt: { lte: now } },
      ],
    },
    orderBy: { nextAttemptAt: "asc" },
    take: config.batchSize,
  });
  let processed = 0;
  let mailStatus: "ready" | "degraded" = "ready";
  for (const candidate of candidates) {
    const claimToken = crypto.randomUUID();
    const claimExpiresAt = new Date(now.getTime() + config.claimLeaseSeconds * 1000);
    const claimed = await prisma.enrollmentNotification.updateMany({
      where: {
        id: candidate.id,
        OR: [
          { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
          { status: "PROCESSING", claimExpiresAt: { lte: now } },
        ],
      },
      data: { status: "PROCESSING", claimToken, claimExpiresAt },
    });
    if (claimed.count !== 1) continue;
    const row = await prisma.enrollmentNotification.findUniqueOrThrow({
      where: { id: candidate.id },
    });
    processed += 1;
    if ((await deliverEnrollmentNotification(prisma, smtp, row, config, now)) === "degraded") {
      mailStatus = "degraded";
    }
  }
  return { processed, mailStatus };
}
