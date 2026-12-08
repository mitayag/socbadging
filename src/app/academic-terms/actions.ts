"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createAcademicCalendar,
  createAcademicTerm,
  ensureAcademicCatalogSeeded,
  setAcademicCalendarAvailability,
  setAcademicTermAvailability,
  updateAcademicTerm,
} from "@/modules/academic-catalog/services/academic-catalog-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function admin() {
  return requireRole(await getCurrentActor(), "ADMIN");
}

function revalidateAcademicCatalog() {
  revalidatePath("/academic-terms");
  revalidatePath("/academic-years");
  revalidatePath("/classes");
}

export async function createCalendarAction(form: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await createAcademicCalendar(actor, {
      code: form.get("code"),
      name: form.get("name"),
    });
  } catch (cause) {
    error = message(cause, "Unable to create the academic calendar.");
  }
  revalidateAcademicCatalog();
  redirect(
    error
      ? `/academic-terms?error=${encodeURIComponent(error)}`
      : "/academic-terms?notice=calendar",
  );
}

export async function availabilityCalendarAction(form: FormData) {
  const actor = await admin();
  const calendarId = String(form.get("calendarId") ?? "");
  const available = form.get("available") === "true";
  let error = "";
  try {
    await setAcademicCalendarAvailability(actor, calendarId, available);
  } catch (cause) {
    error = message(cause, "Unable to change the academic calendar availability.");
  }
  revalidateAcademicCatalog();
  redirect(
    error
      ? `/academic-terms?error=${encodeURIComponent(error)}`
      : `/academic-terms?notice=${available ? "calendar-available" : "calendar-unavailable"}`,
  );
}

export async function createTermAction(form: FormData) {
  const actor = await admin();
  let error = "";
  try {
    await createAcademicTerm(actor, {
      calendarId: form.get("calendarId"),
      name: form.get("name"),
      sequence: form.get("sequence"),
      available: form.get("available") === "true",
    });
  } catch (cause) {
    error = message(cause, "Unable to create the academic term.");
  }
  revalidateAcademicCatalog();
  redirect(
    error ? `/academic-terms?error=${encodeURIComponent(error)}` : "/academic-terms?notice=term",
  );
}

export async function updateTermAction(form: FormData) {
  const actor = await admin();
  const termId = String(form.get("termId") ?? "");
  let error = "";
  try {
    await updateAcademicTerm(actor, termId, {
      calendarId: form.get("calendarId"),
      name: form.get("name"),
      sequence: form.get("sequence"),
      available: form.get("available") === "true",
    });
  } catch (cause) {
    error = message(cause, "Unable to update the academic term.");
  }
  revalidateAcademicCatalog();
  redirect(
    error
      ? `/academic-terms?error=${encodeURIComponent(error)}`
      : "/academic-terms?notice=term-updated",
  );
}

export async function availabilityTermAction(form: FormData) {
  const actor = await admin();
  const termId = String(form.get("termId") ?? "");
  const available = form.get("available") === "true";
  let error = "";
  try {
    await setAcademicTermAvailability(actor, termId, available);
  } catch (cause) {
    error = message(cause, "Unable to change the academic term availability.");
  }
  revalidateAcademicCatalog();
  redirect(
    error
      ? `/academic-terms?error=${encodeURIComponent(error)}`
      : `/academic-terms?notice=${available ? "term-available" : "term-unavailable"}`,
  );
}

export async function seedAcademicCatalogAction() {
  await admin();
  let error = "";
  try {
    await ensureAcademicCatalogSeeded();
  } catch (cause) {
    error = message(cause, "Unable to initialize the academic catalog definitions.");
  }
  revalidateAcademicCatalog();
  redirect(
    error ? `/academic-terms?error=${encodeURIComponent(error)}` : "/academic-terms?notice=seeded",
  );
}
