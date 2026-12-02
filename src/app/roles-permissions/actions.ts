"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  assignFacultyRole,
  createFacultyRole,
  deleteFacultyRole,
  revokeFacultyRole,
  updateFacultyRole,
} from "@/modules/access/services/faculty-permission-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

async function admin() {
  return requireRole(await getCurrentActor(), "ADMIN");
}

function roleFields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    slug: String(formData.get("slug") ?? ""),
    description: String(formData.get("description") ?? ""),
    permissions: formData.getAll("permissions").map(String),
  };
}

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function createRoleAction(formData: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await createFacultyRole(actor, roleFields(formData));
  } catch (cause) {
    error = message(cause, "Unable to create the role.");
  }
  revalidatePath("/roles-permissions");
  redirect(
    error
      ? `/roles-permissions?error=${encodeURIComponent(error)}`
      : "/roles-permissions?notice=role-created",
  );
}

export async function updateRoleAction(formData: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await updateFacultyRole(actor, String(formData.get("roleId") ?? ""), roleFields(formData));
  } catch (cause) {
    error = message(cause, "Unable to update the role.");
  }
  revalidatePath("/roles-permissions");
  redirect(
    error
      ? `/roles-permissions?error=${encodeURIComponent(error)}`
      : "/roles-permissions?notice=role-updated",
  );
}

export async function deleteRoleAction(formData: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await deleteFacultyRole(actor, String(formData.get("roleId") ?? ""));
  } catch (cause) {
    error = message(cause, "Unable to delete the role.");
  }
  revalidatePath("/roles-permissions");
  redirect(
    error
      ? `/roles-permissions?error=${encodeURIComponent(error)}`
      : "/roles-permissions?notice=role-deleted",
  );
}

export async function assignRoleAction(formData: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await assignFacultyRole(actor, {
      userId: String(formData.get("userId") ?? ""),
      roleId: String(formData.get("roleId") ?? ""),
      scope: String(formData.get("scope") ?? "OWN"),
      departmentId: String(formData.get("departmentId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
    });
  } catch (cause) {
    error = message(cause, "Unable to assign the role.");
  }
  revalidatePath("/roles-permissions");
  redirect(
    error
      ? `/roles-permissions?error=${encodeURIComponent(error)}`
      : "/roles-permissions?notice=role-assigned",
  );
}

export async function revokeRoleAction(formData: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await revokeFacultyRole(actor, String(formData.get("assignmentId") ?? ""));
  } catch (cause) {
    error = message(cause, "Unable to revoke the role.");
  }
  revalidatePath("/roles-permissions");
  redirect(
    error
      ? `/roles-permissions?error=${encodeURIComponent(error)}`
      : "/roles-permissions?notice=role-revoked",
  );
}
