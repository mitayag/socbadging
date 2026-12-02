"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { replaceFacultyDelegation } from "@/modules/faculty/services/faculty-delegation-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

export async function replaceDelegationAction(formData: FormData) {
  const actor = requireRole(await getCurrentActor(), "ADMIN");
  const userId = String(formData.get("userId") ?? "");
  let error = "";
  try {
    await replaceFacultyDelegation(actor, userId, {
      roleIds: formData.getAll("roleIds").map(String),
      permissions: formData.getAll("permissions").map(String),
      scope: (["OWN", "DEPARTMENT", "COURSE", "CLASS", "SCHOOL"] as const).includes(
        String(formData.get("delegationScope")) as "OWN",
      )
        ? (String(formData.get("delegationScope")) as
            "OWN" | "DEPARTMENT" | "COURSE" | "CLASS" | "SCHOOL")
        : "OWN",
      departmentId: String(formData.get("departmentId") ?? ""),
      courseId: String(formData.get("delegationCourseId") ?? ""),
      classId: String(formData.get("delegationClassId") ?? ""),
    });
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Unable to update the delegation.";
  }
  revalidatePath(`/faculty/${userId}/delegation`);
  revalidatePath("/roles-permissions");
  revalidatePath("/faculty");
  redirect(
    error
      ? `/faculty/${userId}/delegation?error=${encodeURIComponent(error)}`
      : `/faculty/${userId}/delegation?notice=updated`,
  );
}
