"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import { AuthorizationError, requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  createStaffAccount,
  editStaffAccount,
  replaceStaffRoles,
  resetStaffAccess,
  setStaffStatus,
  StaffConflictError,
  type StaffAccessStatus,
} from "@/modules/staff/services/staff-service";

const returnKeys = ["q", "status", "roleId", "sort", "page", "pageSize"] as const;

const fields = (form: FormData) => ({
  firstName: String(form.get("firstName") ?? ""),
  lastName: String(form.get("lastName") ?? ""),
  email: String(form.get("email") ?? ""),
  designation: String(form.get("designation") ?? ""),
  departmentId: String(form.get("departmentId") ?? ""),
});

async function admin() {
  return requireRole(await getCurrentActor(), "ADMIN");
}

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
  return query ? `/staff?${query}` : "/staff";
}

function errorMessage(error: unknown) {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? "Check the submitted values and try again.";
  }
  if (error instanceof StaffConflictError) return error.message;
  if (error instanceof AuthorizationError) return "Administrator access required.";
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "An account with this email already exists.";
    if (error.code === "P2025") return "The staff account could not be found.";
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed. Please try again.";
}

function refresh(notice: string, form: FormData) {
  revalidatePath("/staff");
  revalidatePath("/dashboard");
  redirect(returnPath(form, { notice }));
}

function fail(form: FormData, error: unknown, extra: Record<string, string | undefined> = {}) {
  redirect(returnPath(form, { error: errorMessage(error), ...extra }));
}

function parseAccessStatus(value: FormDataEntryValue | null): StaffAccessStatus | null {
  return value === "ACTIVE" || value === "INACTIVE" || value === "SUSPENDED" ? value : null;
}

export async function createStaffAction(form: FormData) {
  const actor = await admin();
  try {
    await createStaffAccount(actor, {
      ...fields(form),
      roleIds: form.getAll("roleIds").map(String),
      scope: String(form.get("scope") ?? "SCHOOL"),
      scopeDepartmentId: String(form.get("scopeDepartmentId") ?? ""),
      scopeCourseId: String(form.get("scopeCourseId") ?? ""),
    });
  } catch (error) {
    fail(form, error, { create: "1" });
  }
  refresh("created", form);
}

export async function editStaffAction(form: FormData) {
  const actor = await admin();
  const userId = String(form.get("userId") ?? "");
  try {
    await editStaffAccount(actor, userId, fields(form));
  } catch (error) {
    fail(form, error, { edit: userId });
  }
  refresh("updated", form);
}

export async function statusStaffAction(form: FormData) {
  const actor = await admin();
  const status = parseAccessStatus(form.get("status"));
  const userId = String(form.get("userId") ?? "");
  if (!status) {
    fail(form, new Error("Invalid account status"));
    return;
  }
  try {
    await setStaffStatus(actor, userId, status);
  } catch (error) {
    fail(form, error);
  }
  refresh(
    status === "ACTIVE" ? "reactivated" : status === "INACTIVE" ? "deactivated" : "suspended",
    form,
  );
}

export async function resetStaffAction(form: FormData) {
  const actor = await admin();
  const userId = String(form.get("userId") ?? "");
  try {
    await resetStaffAccess(actor, userId);
  } catch (error) {
    fail(form, error, { reset: userId });
  }
  refresh("access-reset", form);
}

export async function rolesStaffAction(form: FormData) {
  const actor = await admin();
  const userId = String(form.get("userId") ?? "");
  try {
    await replaceStaffRoles(actor, userId, {
      roleIds: form.getAll("roleIds").map(String),
      scope: String(form.get("scope") ?? "SCHOOL"),
      departmentId: String(form.get("scopeDepartmentId") ?? ""),
      courseId: String(form.get("scopeCourseId") ?? ""),
    });
  } catch (error) {
    fail(form, error, { roles: userId });
  }
  refresh("roles-updated", form);
}
