"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createDepartmentWithDetails,
  deleteDepartment,
  setDepartmentStatusManaged,
  updateDepartmentDetails,
} from "@/modules/departments/services/department-management-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

function fields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    code: String(formData.get("code") ?? ""),
    description: String(formData.get("description") ?? ""),
    headUserId: String(formData.get("headUserId") ?? ""),
  };
}

async function admin() {
  return requireRole(await getCurrentActor(), "ADMIN");
}

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function createDepartmentAction(formData: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await createDepartmentWithDetails(actor, fields(formData));
  } catch (cause) {
    error = message(cause, "Unable to create the department.");
  }
  revalidatePath("/departments");
  revalidatePath("/faculty");
  redirect(
    error ? `/departments?error=${encodeURIComponent(error)}` : "/departments?notice=created",
  );
}

export async function updateDepartmentAction(formData: FormData) {
  const actor = await admin();
  const departmentId = String(formData.get("departmentId") ?? "");
  let error = "";
  try {
    await updateDepartmentDetails(actor, departmentId, fields(formData));
  } catch (cause) {
    error = message(cause, "Unable to update the department.");
  }
  revalidatePath("/departments");
  revalidatePath("/faculty");
  redirect(
    error ? `/departments?error=${encodeURIComponent(error)}` : "/departments?notice=updated",
  );
}

export async function statusDepartmentAction(formData: FormData) {
  const actor = await admin();
  const departmentId = String(formData.get("departmentId") ?? "");
  const status = String(formData.get("status")) === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
  let error = "";
  try {
    await setDepartmentStatusManaged(actor, departmentId, status);
  } catch (cause) {
    error = message(cause, "Unable to change the department status.");
  }
  revalidatePath("/departments");
  revalidatePath("/faculty");
  redirect(
    error
      ? `/departments?error=${encodeURIComponent(error)}`
      : `/departments?notice=${status === "ACTIVE" ? "reopened" : "archived"}`,
  );
}

export async function deleteDepartmentAction(formData: FormData) {
  const actor = await admin();
  const departmentId = String(formData.get("departmentId") ?? "");
  let error = "";
  try {
    await deleteDepartment(actor, departmentId);
  } catch (cause) {
    error = message(cause, "Unable to delete the department.");
  }
  revalidatePath("/departments");
  revalidatePath("/faculty");
  redirect(
    error ? `/departments?error=${encodeURIComponent(error)}` : "/departments?notice=deleted",
  );
}
