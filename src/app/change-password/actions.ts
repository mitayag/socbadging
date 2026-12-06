"use server";

import { redirect } from "next/navigation";
import { ZodError } from "zod";

import {
  AccountPasswordError,
  completeRequiredStaffPasswordChange,
} from "@/modules/identity/services/account-service";
import { AuthorizationError } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

export async function changeRequiredStaffPasswordAction(formData: FormData) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student/change-password");

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (newPassword !== confirmPassword) redirect("/change-password?error=mismatch");

  try {
    await completeRequiredStaffPasswordChange(actor, { currentPassword, newPassword });
  } catch (error) {
    if (error instanceof ZodError) redirect("/change-password?error=policy");
    if (error instanceof AccountPasswordError) {
      redirect(
        error.message.includes("expired")
          ? "/change-password?error=expired"
          : "/change-password?error=current",
      );
    }
    if (error instanceof AuthorizationError) {
      redirect("/dashboard");
    }
    throw error;
  }
  redirect("/login?notice=password-updated");
}
