"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ImportCommitState } from "@/components/rosters/import-types";
import {
  AuthorizationError,
  requireRole,
  requireStaff,
} from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  addStudent,
  bulkRemoveEnrollments,
  bulkResendWelcome,
  bulkRestoreEnrollments,
  editStudent,
  resolveRosterStudentIds,
  setEnrollmentStatus,
} from "@/modules/rosters/services/roster-service";
import { commitImportPreview } from "@/modules/rosters/services/import-service";
import {
  studentPortalStatusOrder,
  type StudentPortalStatus,
} from "@/modules/student/services/student-portal-status";
const fields = (f: FormData) => ({
  studentNumber: String(f.get("studentNumber") ?? ""),
  firstName: String(f.get("firstName") ?? ""),
  lastName: String(f.get("lastName") ?? ""),
  email: String(f.get("email") ?? ""),
});
async function actor() {
  return requireRole(await getCurrentActor(), "FACULTY");
}
async function managerActor() {
  return requireStaff(await getCurrentActor());
}
export async function addStudentAction(form: FormData) {
  const classId = String(form.get("classId"));
  await addStudent(await actor(), classId, fields(form));
  revalidatePath(`/classes/${classId}/students`);
  redirect(`/classes/${classId}/students?notice=added`);
}
export async function editStudentAction(form: FormData) {
  const classId = String(form.get("classId"));
  await editStudent(await actor(), classId, String(form.get("studentId")), fields(form));
  revalidatePath(`/classes/${classId}/students`);
  redirect(`/classes/${classId}/students?notice=updated`);
}
export async function enrollmentAction(form: FormData) {
  const classId = String(form.get("classId"));
  const status = String(form.get("status")) === "ACTIVE" ? "ACTIVE" : "REMOVED";
  await setEnrollmentStatus(await actor(), classId, String(form.get("studentId")), status);
  revalidatePath(`/classes/${classId}/students`);
  redirect(`/classes/${classId}/students?notice=${status === "ACTIVE" ? "restored" : "removed"}`);
}
const safeImportErrors = new Set([
  "Import preview is no longer available",
  "Resolve all validation errors before commit",
  "Import preview belongs to another user",
]);
export async function commitImportAction(
  _previousState: ImportCommitState,
  form: FormData,
): Promise<ImportCommitState> {
  const previewId = String(form.get("previewId") ?? "").trim();
  if (!previewId || previewId.length > 191) {
    return {
      status: "error",
      message: "Import preview is missing or expired. Review the file again before importing.",
      importedCount: 0,
    };
  }
  try {
    const result = await commitImportPreview(await actor(), previewId);
    revalidatePath(`/classes/${result.classId}/students`);
    return {
      status: "success",
      message: `Imported ${result.importedCount} ${
        result.importedCount === 1 ? "student" : "students"
      } into the class roster.`,
      importedCount: result.importedCount,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return {
        status: "error",
        message: "You do not have permission to import this roster.",
        importedCount: 0,
      };
    }
    if (error instanceof Error && safeImportErrors.has(error.message)) {
      return { status: "error", message: error.message, importedCount: 0 };
    }
    return {
      status: "error",
      message: "The roster could not be imported. Review the file and try again.",
      importedCount: 0,
    };
  }
}

export async function bulkEnrollmentAction(formData: FormData) {
  const classId = String(formData.get("classId") ?? "");
  const intent = String(formData.get("intent") ?? "remove");
  const scope = formData.get("scope") === "all" ? "all" : "selected";
  const filterStatus =
    formData.get("filterStatus") === "ACTIVE" || formData.get("filterStatus") === "REMOVED"
      ? (formData.get("filterStatus") as "ACTIVE" | "REMOVED")
      : undefined;
  const rawPortalStatus = String(formData.get("portalStatus") ?? "");
  const portalStatus = studentPortalStatusOrder.includes(rawPortalStatus as StudentPortalStatus)
    ? (rawPortalStatus as StudentPortalStatus)
    : undefined;
  const studentIds = formData.getAll("studentIds").map((value) => String(value));
  let summary: Awaited<ReturnType<typeof bulkRemoveEnrollments>> | null = null;
  let error = "";
  try {
    const current = await managerActor();
    const ids = await resolveRosterStudentIds(current, classId, {
      studentIds,
      scope,
      query: String(formData.get("q") ?? ""),
      status: filterStatus,
      portalStatus,
    });
    if (ids.length) {
      summary =
        intent === "resend-welcome"
          ? await bulkResendWelcome(current, classId, ids)
          : intent === "restore"
            ? await bulkRestoreEnrollments(current, classId, ids)
            : await bulkRemoveEnrollments(current, classId, ids);
    }
  } catch (cause) {
    error =
      cause instanceof AuthorizationError
        ? "You do not have permission to manage this class roster."
        : cause instanceof Error
          ? cause.message
          : "Unable to complete the bulk enrollment action.";
  }
  revalidatePath(`/classes/${classId}/students`);
  if (error) {
    redirect(`/classes/${classId}/students?error=${encodeURIComponent(error)}`);
  }
  const params = new URLSearchParams({ notice: `bulk-${intent}` });
  if (summary) {
    params.set("removed", String(summary.removed));
    params.set("restored", String(summary.restored));
    params.set("resent", String(summary.resent));
    params.set("skipped", String(summary.skipped));
    params.set("failed", String(summary.failed));
  }
  redirect(`/classes/${classId}/students?${params.toString()}`);
}

export async function resendWelcomeAction(formData: FormData) {
  const classId = String(formData.get("classId") ?? "");
  const studentId = String(formData.get("studentId") ?? "");
  let error = "";
  try {
    await bulkResendWelcome(await managerActor(), classId, [studentId]);
  } catch (cause) {
    error =
      cause instanceof AuthorizationError
        ? "You do not have permission to resend this welcome email."
        : cause instanceof Error
          ? cause.message
          : "Unable to resend the welcome email.";
  }
  revalidatePath(`/classes/${classId}/students`);
  if (error) redirect(`/classes/${classId}/students?error=${encodeURIComponent(error)}`);
  redirect(`/classes/${classId}/students?notice=bulk-resend-welcome&resent=1`);
}
