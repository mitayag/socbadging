"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  reactivateFaculty,
  resendFacultyActivation,
  suspendFaculty,
} from "@/modules/faculty/services/faculty-lifecycle-service";
import { resetFacultyAccessDelegated } from "@/modules/faculty/services/faculty-delegation-service";
import { requireStaff } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

const returnKeys = ["q", "status", "sort", "page", "pageSize"] as const;

function returnPath(form: FormData, extra: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams();
  for (const key of returnKeys) {
    const value = form.get(key);
    if (typeof value === "string" && value) params.set(key, value);
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `/faculty-support?${query}` : "/faculty-support";
}

async function supportActor() {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  return requireStaff(actor);
}

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function resetFacultyPasswordDelegatedAction(formData: FormData) {
  const actor = await supportActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (userId === actor.id) throw new Error("You cannot reset your own access here.");
    await resetFacultyAccessDelegated(
      actor,
      userId,
      String(formData.get("temporaryPassword") ?? ""),
    );
  } catch (cause) {
    error = message(cause, "Unable to reset the faculty password.");
  }
  revalidatePath("/faculty-support");
  redirect(
    error ? returnPath(formData, { error }) : returnPath(formData, { notice: "password-reset" }),
  );
}

export async function resendFacultyActivationSupportAction(formData: FormData) {
  const actor = await supportActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (userId === actor.id) throw new Error("You cannot resend your own activation here.");
    await resendFacultyActivation(actor, userId);
  } catch (cause) {
    error = message(cause, "Unable to queue activation instructions.");
  }
  revalidatePath("/faculty-support");
  redirect(
    error ? returnPath(formData, { error }) : returnPath(formData, { notice: "activation-resent" }),
  );
}

export async function suspendFacultySupportAction(formData: FormData) {
  const actor = await supportActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (userId === actor.id) throw new Error("You cannot suspend your own access.");
    await suspendFaculty(actor, userId, {
      reason: String(formData.get("reason") ?? ""),
      remarks: String(formData.get("remarks") ?? ""),
      expiresAt: String(formData.get("expiresAt") ?? "") || null,
    });
  } catch (cause) {
    error = message(cause, "Unable to suspend the faculty account.");
  }
  revalidatePath("/faculty-support");
  redirect(error ? returnPath(formData, { error }) : returnPath(formData, { notice: "suspended" }));
}

export async function reactivateFacultySupportAction(formData: FormData) {
  const actor = await supportActor();
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    if (userId === actor.id) throw new Error("You cannot reactivate your own access.");
    await reactivateFaculty(actor, userId, {
      reason: String(formData.get("reason") ?? ""),
      remarks: String(formData.get("remarks") ?? ""),
    });
  } catch (cause) {
    error = message(cause, "Unable to reactivate the faculty account.");
  }
  revalidatePath("/faculty-support");
  redirect(
    error ? returnPath(formData, { error }) : returnPath(formData, { notice: "reactivated" }),
  );
}
