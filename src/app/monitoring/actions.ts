"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  createRequiredBadgeMapping,
  setNonIssuanceReason,
} from "@/modules/monitoring/services/monitoring-service";
import { queueMonitoringReminders } from "@/modules/monitoring/services/monitoring-reminder-service";

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function createMappingAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await createRequiredBadgeMapping(actor, {
      courseId: String(formData.get("courseId") ?? ""),
      term: String(formData.get("term") ?? ""),
      gradingPeriod: String(formData.get("gradingPeriod") ?? ""),
      badgeDefinitionId: String(formData.get("badgeDefinitionId") ?? ""),
      deadlineAt: String(formData.get("deadlineAt") ?? ""),
    });
  } catch (cause) {
    error = message(cause, "Unable to save the required badge.");
  }
  revalidatePath("/monitoring");
  redirect(
    error ? `/monitoring?error=${encodeURIComponent(error)}` : "/monitoring?notice=mapping-saved",
  );
}

export async function reasonAction(formData: FormData) {
  const actor = await getCurrentActor();
  const classId = String(formData.get("classId") ?? "");
  const badgeDefinitionId = String(formData.get("badgeDefinitionId") ?? "");
  const studentId = String(formData.get("studentId") ?? "");
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await setNonIssuanceReason(actor, {
      classId,
      badgeDefinitionId,
      studentId,
      category: String(formData.get("category") ?? "OTHER"),
      note: String(formData.get("note") ?? ""),
    });
  } catch (cause) {
    error = message(cause, "Unable to record the non-issuance reason.");
  }
  const base = `/monitoring?classId=${encodeURIComponent(classId)}&badgeDefinitionId=${encodeURIComponent(badgeDefinitionId)}`;
  revalidatePath("/monitoring");
  redirect(error ? `${base}&error=${encodeURIComponent(error)}` : `${base}&notice=reason-saved`);
}

export async function sendRemindersAction(formData: FormData) {
  const actor = await getCurrentActor();
  let error = "";
  let count = 0;
  try {
    if (!actor) throw new Error("You are not authorized.");
    const keys = formData.getAll("keys").map(String).filter(Boolean);
    const result = await queueMonitoringReminders(actor, keys);
    count = result.created.length;
  } catch (cause) {
    error = message(cause, "Unable to queue reminders.");
  }
  revalidatePath("/monitoring");
  redirect(
    error
      ? `/monitoring?error=${encodeURIComponent(error)}`
      : `/monitoring?notice=reminders-queued&count=${count}`,
  );
}
