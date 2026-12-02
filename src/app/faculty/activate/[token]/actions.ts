"use server";

import { redirect } from "next/navigation";

import {
  activateFacultyAccount,
  FacultyLifecycleError,
} from "@/modules/faculty/services/faculty-lifecycle-service";

export async function activateFacultyAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const path = `/faculty/activate/${encodeURIComponent(token)}`;
  if (password !== confirmPassword) redirect(`${path}?error=mismatch`);
  try {
    await activateFacultyAccount(token, password);
  } catch (error) {
    if (error instanceof FacultyLifecycleError) redirect(`${path}?error=invalid`);
    throw error;
  }
  redirect("/login?notice=faculty-activated");
}
