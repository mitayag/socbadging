"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createAcademicYear,
  deleteAcademicYear,
  setAcademicYearAvailability,
  updateAcademicYear,
} from "@/modules/academic-catalog/services/academic-catalog-service";
import {
  clearCurrentAcademicPeriod,
  deleteAcademicPeriod,
  ensurePeriodsForAcademicYear,
  setCurrentAcademicPeriod,
  updateAcademicPeriodStatus,
} from "@/modules/academic-catalog/services/academic-period-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function admin() {
  return requireRole(await getCurrentActor(), "ADMIN");
}

function revalidateAcademicCatalog() {
  revalidatePath("/academic-years");
  revalidatePath("/academic-terms");
  revalidatePath("/classes");
}

export async function createAcademicYearAction(form: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await createAcademicYear(actor, { startYear: form.get("startYear") });
  } catch (cause) {
    error = message(cause, "Unable to create the academic year.");
  }
  revalidatePath("/academic-years");
  redirect(
    error ? `/academic-years?error=${encodeURIComponent(error)}` : "/academic-years?notice=created",
  );
}

export async function updateAcademicYearAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  let error = "";
  try {
    await updateAcademicYear(actor, academicYearId, { startYear: form.get("startYear") });
  } catch (cause) {
    error = message(cause, "Unable to update the academic year.");
  }
  revalidateAcademicCatalog();
  redirect(
    error ? `/academic-years?error=${encodeURIComponent(error)}` : "/academic-years?notice=updated",
  );
}

export async function availabilityAcademicYearAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  const available = form.get("available") === "true";
  let error = "";
  try {
    await setAcademicYearAvailability(actor, academicYearId, available);
  } catch (cause) {
    error = message(cause, "Unable to change the academic year availability.");
  }
  revalidateAcademicCatalog();
  redirect(
    error
      ? `/academic-years?error=${encodeURIComponent(error)}`
      : `/academic-years?notice=${available ? "reopened" : "closed"}`,
  );
}

export async function deleteAcademicYearAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  let error = "";
  try {
    await deleteAcademicYear(actor, academicYearId);
  } catch (cause) {
    error = message(cause, "Unable to delete the academic year.");
  }
  revalidateAcademicCatalog();
  redirect(
    error ? `/academic-years?error=${encodeURIComponent(error)}` : "/academic-years?notice=deleted",
  );
}

export async function ensurePeriodsAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  let error = "";
  let created = 0;
  try {
    ({ created } = await ensurePeriodsForAcademicYear(actor, academicYearId));
  } catch (cause) {
    error = message(cause, "Unable to create missing academic periods.");
  }
  revalidateAcademicCatalog();
  revalidatePath(`/academic-years/${academicYearId}`);
  redirect(
    error
      ? `/academic-years/${academicYearId}?error=${encodeURIComponent(error)}`
      : `/academic-years/${academicYearId}?notice=periods-${created}`,
  );
}

export async function statusPeriodAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  const periodId = String(form.get("periodId") ?? "");
  let error = "";
  try {
    await updateAcademicPeriodStatus(actor, periodId, String(form.get("status") ?? ""));
  } catch (cause) {
    error = message(cause, "Unable to change the academic period status.");
  }
  revalidateAcademicCatalog();
  revalidatePath(`/academic-years/${academicYearId}`);
  redirect(
    error
      ? `/academic-years/${academicYearId}?error=${encodeURIComponent(error)}`
      : `/academic-years/${academicYearId}?notice=period-status`,
  );
}

export async function setCurrentPeriodAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  const periodId = String(form.get("periodId") ?? "");
  let error = "";
  try {
    await setCurrentAcademicPeriod(actor, periodId);
  } catch (cause) {
    error = message(cause, "Unable to set the current academic period.");
  }
  revalidateAcademicCatalog();
  revalidatePath(`/academic-years/${academicYearId}`);
  redirect(
    error
      ? `/academic-years/${academicYearId}?error=${encodeURIComponent(error)}`
      : `/academic-years/${academicYearId}?notice=current`,
  );
}

export async function clearCurrentPeriodAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  const calendarId = String(form.get("calendarId") ?? "");
  let error = "";
  try {
    await clearCurrentAcademicPeriod(actor, calendarId);
  } catch (cause) {
    error = message(cause, "Unable to clear the current academic period.");
  }
  revalidateAcademicCatalog();
  revalidatePath(`/academic-years/${academicYearId}`);
  redirect(
    error
      ? `/academic-years/${academicYearId}?error=${encodeURIComponent(error)}`
      : `/academic-years/${academicYearId}?notice=current-cleared`,
  );
}

export async function deletePeriodAction(form: FormData) {
  const actor = await admin();
  const academicYearId = String(form.get("academicYearId") ?? "");
  const periodId = String(form.get("periodId") ?? "");
  let error = "";
  try {
    await deleteAcademicPeriod(actor, periodId);
  } catch (cause) {
    error = message(cause, "Unable to delete the academic period.");
  }
  revalidateAcademicCatalog();
  revalidatePath(`/academic-years/${academicYearId}`);
  redirect(
    error
      ? `/academic-years/${academicYearId}?error=${encodeURIComponent(error)}`
      : `/academic-years/${academicYearId}?notice=period-deleted`,
  );
}
