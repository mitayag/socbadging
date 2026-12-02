"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  reactivateFaculty,
  resendFacultyActivation,
  suspendFaculty,
} from "@/modules/faculty/services/faculty-lifecycle-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function suspendFacultyAction(formData: FormData) {
  const actor = await getCurrentActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await suspendFaculty(actor, userId, {
      reason: String(formData.get("reason") ?? ""),
      remarks: String(formData.get("remarks") ?? ""),
      expiresAt: String(formData.get("expiresAt") ?? "") || null,
    });
  } catch (cause) {
    error = message(cause, "Unable to suspend the faculty account.");
  }
  revalidatePath("/faculty");
  revalidatePath(`/faculty/${userId}/suspension`);
  redirect(
    error
      ? `/faculty/${userId}/suspension?error=${encodeURIComponent(error)}`
      : `/faculty/${userId}/suspension?notice=suspended`,
  );
}

export async function reactivateFacultyAction(formData: FormData) {
  const actor = await getCurrentActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await reactivateFaculty(actor, userId, {
      reason: String(formData.get("reason") ?? ""),
      remarks: String(formData.get("remarks") ?? ""),
    });
  } catch (cause) {
    error = message(cause, "Unable to reactivate the faculty account.");
  }
  revalidatePath("/faculty");
  revalidatePath(`/faculty/${userId}/suspension`);
  redirect(
    error
      ? `/faculty/${userId}/suspension?error=${encodeURIComponent(error)}`
      : `/faculty/${userId}/suspension?notice=reactivated`,
  );
}

export async function resendActivationAction(formData: FormData) {
  const actor = await getCurrentActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (!actor) throw new Error("You are not authorized.");
    await resendFacultyActivation(actor, userId);
  } catch (cause) {
    error = message(cause, "Unable to queue activation instructions.");
  }
  revalidatePath(`/faculty/${userId}/suspension`);
  redirect(
    error
      ? `/faculty/${userId}/suspension?error=${encodeURIComponent(error)}`
      : `/faculty/${userId}/suspension?notice=activation-resent`,
  );
}
