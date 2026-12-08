"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ClassDeletionBlockedError,
  createClass,
  deleteClass,
  editClass,
  restoreClass,
  setClassStatus,
} from "@/modules/classes/services/class-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { requireAuthenticated } from "@/modules/identity/policies/authorization";
const fields = (form: FormData) => ({
  classCode: String(form.get("classCode") ?? ""),
  courseId: form.has("courseId") ? String(form.get("courseId")) : undefined,
  courseCode: String(form.get("courseCode") ?? ""),
  title: String(form.get("title") ?? ""),
  section: String(form.get("section") ?? ""),
  term: form.has("term") ? String(form.get("term")) : undefined,
  academicYear: form.has("academicYear") ? String(form.get("academicYear")) : undefined,
  academicPeriodMode: form.has("academicPeriodMode")
    ? String(form.get("academicPeriodMode"))
    : undefined,
  academicYearId: form.has("academicYearId") ? String(form.get("academicYearId")) : undefined,
  academicCalendarId: form.has("academicCalendarId")
    ? String(form.get("academicCalendarId"))
    : undefined,
  academicTermId: form.has("academicTermId") ? String(form.get("academicTermId")) : undefined,
  description: String(form.get("description") ?? ""),
});
async function actor() {
  return requireAuthenticated(await getCurrentActor());
}

function revalidateClassViews() {
  revalidatePath("/classes");
  revalidatePath("/classes/archived");
  revalidatePath("/dashboard");
  revalidatePath("/monitoring");
}

export async function createClassAction(form: FormData) {
  await createClass(await actor(), fields(form));
  revalidateClassViews();
  redirect("/classes?notice=created");
}
export async function editClassAction(form: FormData) {
  await editClass(await actor(), String(form.get("classId") ?? ""), fields(form));
  revalidateClassViews();
  redirect("/classes?notice=updated");
}
export async function archiveClassAction(form: FormData) {
  await setClassStatus(await actor(), String(form.get("classId") ?? ""), "ARCHIVED");
  revalidateClassViews();
  redirect("/classes?notice=archived");
}
export async function restoreClassAction(form: FormData) {
  await restoreClass(await actor(), String(form.get("classId") ?? ""));
  revalidateClassViews();
  redirect("/classes/archived?notice=restored");
}
export async function deleteClassAction(form: FormData) {
  const returnTo = String(form.get("returnTo") ?? "");
  const base = returnTo === "archived" ? "/classes/archived" : "/classes";
  try {
    await deleteClass(await actor(), String(form.get("classId") ?? ""));
  } catch (error) {
    if (error instanceof ClassDeletionBlockedError) {
      const query = new URLSearchParams({ error: error.message });
      redirect(`${base}?${query.toString()}`);
    }
    throw error;
  }
  revalidateClassViews();
  redirect(`${base}?notice=deleted`);
}
