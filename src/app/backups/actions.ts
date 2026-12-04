"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createBackup,
  createBackupDownloadGrant,
  createSigningKeyBackup,
  deleteBackupArtifact,
  importBackup,
  runRestoreDrill,
  updateBackupSchedule,
  verifyBackup,
} from "@/modules/backup/services/backup-service";
import { updateBackupNotificationSettings } from "@/modules/backup/services/backup-notification-settings-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function finish(notice: string, error: string) {
  revalidatePath("/backups");
  redirect(error ? `/backups?error=${encodeURIComponent(error)}` : `/backups?notice=${notice}`);
}

export async function createBackupAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await createBackup(actor, formData.get("type") === "PRE_UPGRADE" ? "PRE_UPGRADE" : "MANUAL");
  } catch (cause) {
    error = message(cause, "Unable to create backup.");
  }
  await finish("backup-created", error);
}

export async function requestBackupDownloadAction(formData: FormData) {
  const actor = await getCurrentActor();
  const jobId = String(formData.get("jobId") ?? "");
  let error = "";
  let token = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    token = await createBackupDownloadGrant(actor, jobId, String(formData.get("password") ?? ""));
  } catch (cause) {
    error = message(cause, "Unable to authorize backup download.");
  }
  if (error) redirect(`/backups?error=${encodeURIComponent(error)}`);
  redirect(`/api/backups/${encodeURIComponent(jobId)}/download?token=${encodeURIComponent(token)}`);
}

export async function verifyBackupAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await verifyBackup(actor, String(formData.get("jobId") ?? ""));
  } catch (cause) {
    error = message(cause, "Unable to verify backup.");
  }
  await finish("backup-verified", error);
}

export async function drillBackupAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await runRestoreDrill(
      actor,
      String(formData.get("jobId") ?? ""),
      formData.get("source") === "offsite" ? "offsite" : "local",
    );
  } catch (cause) {
    error = message(cause, "Restore drill failed.");
  }
  await finish("drill-passed", error);
}

export async function signingKeyBackupAction() {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await createSigningKeyBackup(actor);
  } catch (cause) {
    error = message(cause, "Unable to back up signing key.");
  }
  await finish("signing-key-backup", error);
}

export async function importBackupAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    const file = formData.get("backupFile");
    if (!(file instanceof File)) throw new Error("Select an encrypted backup archive.");
    await importBackup(actor, file);
  } catch (cause) {
    error = message(cause, "Unable to import backup.");
  }
  await finish("backup-imported", error);
}

export async function scheduleBackupAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await updateBackupSchedule(actor, {
      enabled: formData.get("enabled") === "on",
      intervalHours: Number(formData.get("intervalHours") ?? 24),
      retentionDays: Number(formData.get("retentionDays") ?? 30),
    });
  } catch (cause) {
    error = message(cause, "Unable to update backup schedule.");
  }
  await finish("schedule-updated", error);
}

export async function deleteBackupAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await deleteBackupArtifact(actor, String(formData.get("jobId") ?? ""));
  } catch (cause) {
    error = message(cause, "Unable to delete backup.");
  }
  await finish("backup-deleted", error);
}

export async function notificationSettingsAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await updateBackupNotificationSettings(actor, {
      enabled: formData.get("enabled") === "on",
      notifyOnSuccess: formData.get("notifyOnSuccess") === "on",
      notifyOnFailure: formData.get("notifyOnFailure") === "on",
      notifyOnVerificationFailure: formData.get("notifyOnVerificationFailure") === "on",
      notifyOnStorageWarning: formData.get("notifyOnStorageWarning") === "on",
      notifyOnRestoreDrill: formData.get("notifyOnRestoreDrill") === "on",
      cooldownMinutes: Number(formData.get("cooldownMinutes") ?? 60),
      recipientUserIds: formData.getAll("recipientUserIds").map(String),
    });
  } catch (cause) {
    error = message(cause, "Unable to update backup notification settings.");
  }
  await finish("notification-settings-updated", error);
}
