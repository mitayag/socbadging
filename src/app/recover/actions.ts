"use server";

import { redirect } from "next/navigation";

import {
  requestStaffPasswordRecovery,
  resetStaffPassword,
  StaffPasswordRecoveryError,
} from "@/modules/identity/services/staff-password-recovery";
import { sendStaffPasswordResetEmail } from "@/modules/identity/services/staff-password-recovery-email";
import { writeStructuredLog } from "@/platform/logging/structured-log";
import { consumeRateLimit } from "@/platform/security/shared-rate-limit";

export async function requestStaffRecoveryAction(formData: FormData) {
  const email = String(formData.get("email") ?? "")
    .trim()
    .slice(0, 191);
  const rateLimit = await consumeRateLimit({
    policy: "reset",
    key: `staff-recovery\u0000${email.toLowerCase()}`,
  });
  if (rateLimit.allowed && email) {
    try {
      const result = await requestStaffPasswordRecovery(email);
      writeStructuredLog("staff.recovery_request", { found: Boolean(result) });
      if (result) {
        await sendStaffPasswordResetEmail({
          userId: result.userId,
          to: result.email,
          firstName: result.firstName,
          token: result.token,
          expiresAt: result.expiresAt,
        }).catch(() => {
          writeStructuredLog("staff.recovery_email", { sent: false });
        });
      }
    } catch {
      writeStructuredLog("staff.recovery_request", { found: false });
    }
  }
  redirect("/recover?notice=sent");
}

export async function resetStaffPasswordAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const path = `/recover/${encodeURIComponent(token)}`;
  if (password !== confirmPassword) redirect(`${path}?error=mismatch`);
  try {
    await resetStaffPassword(token, password);
  } catch (error) {
    if (error instanceof StaffPasswordRecoveryError) redirect(`${path}?error=invalid`);
    throw error;
  }
  redirect("/login?notice=staff-password-reset");
}
