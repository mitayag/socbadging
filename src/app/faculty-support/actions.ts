"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { resetFacultyAccessDelegated } from "@/modules/faculty/services/faculty-delegation-service";
import { requireStaff } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

export async function resetFacultyPasswordDelegatedAction(formData: FormData) {
  const actor = requireStaff(await getCurrentActor());
  let error = "";
  try {
    await resetFacultyAccessDelegated(
      actor,
      String(formData.get("userId") ?? ""),
      String(formData.get("temporaryPassword") ?? ""),
    );
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Unable to reset the faculty password.";
  }
  revalidatePath("/faculty-support");
  redirect(
    error ? `/faculty-support?error=${encodeURIComponent(error)}` : "/faculty-support?notice=reset",
  );
}
