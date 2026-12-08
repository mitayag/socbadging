import "server-only";

import { Prisma } from "@prisma/client";

import {
  resolveLegacyAcademicTerm,
  type AcademicCalendarCode,
} from "@/modules/academic-catalog/academic-calendar-shared";
import {
  listAcademicCalendarOptions,
  listAcademicTermOptions,
  listAcademicYearOptions,
} from "@/modules/academic-catalog/services/academic-catalog-service";
import { normalizeAcademicYear } from "@/modules/classes/academic-year";
import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

export type ClassAcademicPeriodInput = {
  academicPeriodMode?: string;
  academicYearId?: string;
  academicCalendarId?: string;
  academicTermId?: string;
  academicYear?: string;
  term?: string;
};

export type ClassAcademicPeriodOptions = {
  years: Awaited<ReturnType<typeof listAcademicYearOptions>>;
  calendars: Awaited<ReturnType<typeof listAcademicCalendarOptions>>;
  terms: Awaited<ReturnType<typeof listAcademicTermOptions>>;
};

export async function listClassAcademicPeriodOptions(
  actor: Actor,
): Promise<ClassAcademicPeriodOptions> {
  requireRole(actor, ["ADMIN", "FACULTY"]);
  const [years, calendars, terms] = await Promise.all([
    listAcademicYearOptions(actor),
    listAcademicCalendarOptions(actor),
    listAcademicTermOptions(actor),
  ]);
  return { years, calendars, terms };
}

function periodError(message: string) {
  return new Error(message);
}

export function assertAcademicPeriodInputShape(
  input: ClassAcademicPeriodInput,
  options: { forCreate: boolean },
) {
  if (input.academicPeriodMode === "preserve") {
    if (options.forCreate) {
      throw periodError("Select an academic period for the new class.");
    }
    return;
  }
  const hasTriad = Boolean(
    input.academicYearId || input.academicCalendarId || input.academicTermId,
  );
  if (hasTriad) {
    if (!input.academicYearId || !input.academicCalendarId || !input.academicTermId) {
      throw periodError("Select the academic year, calendar and term together.");
    }
    return;
  }
  if (input.academicYear !== undefined || input.term !== undefined) {
    const yearLabel = normalizeAcademicYear(input.academicYear ?? "");
    if (!yearLabel) {
      throw periodError("Enter two consecutive four-digit years, such as 2026-2027.");
    }
    if (!resolveLegacyAcademicTerm(input.term ?? "")) {
      throw periodError(
        `The legacy academic term "${input.term ?? ""}" is ambiguous. Select an academic year, calendar and term from the catalog.`,
      );
    }
    return;
  }
  if (options.forCreate) {
    throw periodError("Select an academic period for the new class.");
  }
}

export async function resolveClassAcademicPeriod(
  tx: Prisma.TransactionClient,
  input: ClassAcademicPeriodInput,
  options: { existingPeriodId?: string | null; forCreate: boolean },
): Promise<{ academicPeriodId: string; academicYear: string; term: string } | null> {
  const mode = input.academicPeriodMode;
  if (mode === "preserve") {
    if (options.forCreate) {
      throw periodError("Select an academic period for the new class.");
    }
    return null;
  }

  const hasTriad = Boolean(
    input.academicYearId || input.academicCalendarId || input.academicTermId,
  );
  if (hasTriad) {
    if (!input.academicYearId || !input.academicCalendarId || !input.academicTermId) {
      throw periodError("Select the academic year, calendar and term together.");
    }
    return resolveTriad(tx, input.academicYearId, input.academicCalendarId, input.academicTermId, {
      existingPeriodId: options.existingPeriodId,
      forCreate: options.forCreate,
    });
  }

  if (input.academicYear !== undefined || input.term !== undefined) {
    return resolveLegacy(tx, input.academicYear ?? "", input.term ?? "", {
      existingPeriodId: options.existingPeriodId,
      forCreate: options.forCreate,
    });
  }

  if (!options.forCreate && options.existingPeriodId) return null;
  if (!options.forCreate) return null;
  throw periodError("Select an academic period for the new class.");
}

async function resolveTriad(
  tx: Prisma.TransactionClient,
  academicYearId: string,
  academicCalendarId: string,
  academicTermId: string,
  options: { existingPeriodId?: string | null; forCreate: boolean },
) {
  const [year, calendar, term, period] = await Promise.all([
    tx.academicYear.findUnique({ where: { id: academicYearId } }),
    tx.academicCalendar.findUnique({ where: { id: academicCalendarId } }),
    tx.academicTerm.findFirst({
      where: { id: academicTermId, calendarId: academicCalendarId },
    }),
    tx.academicPeriod.findUnique({
      where: { academicYearId_termId: { academicYearId, termId: academicTermId } },
    }),
  ]);
  if (!year) throw periodError("Select a valid academic year.");
  if (!calendar) throw periodError("Select a valid academic calendar.");
  if (!term) throw periodError("Select a term that belongs to the chosen academic calendar.");
  if (!period) {
    throw periodError("No academic period exists for that year, calendar and term combination.");
  }
  assertUsable({ year, calendar, term, period, options });
  return {
    academicPeriodId: period.id,
    academicYear: year.label,
    term: term.name,
  };
}

async function resolveLegacy(
  tx: Prisma.TransactionClient,
  rawYear: string,
  rawTerm: string,
  options: { existingPeriodId?: string | null; forCreate: boolean },
) {
  const yearLabel = normalizeAcademicYear(rawYear);
  if (!yearLabel) {
    throw periodError("Enter two consecutive four-digit years, such as 2026-2027.");
  }
  const mapped = resolveLegacyAcademicTerm(rawTerm);
  if (!mapped) {
    throw periodError(
      `The legacy academic term "${rawTerm}" is ambiguous. Select an academic year, calendar and term from the catalog.`,
    );
  }
  const [year, calendar, term] = await Promise.all([
    tx.academicYear.findUnique({ where: { label: yearLabel } }),
    tx.academicCalendar.findUnique({ where: { code: mapped.calendarCode } }),
    tx.academicTerm.findFirst({
      where: {
        name: mapped.termName,
        calendar: { code: mapped.calendarCode },
      },
    }),
  ]);
  if (!year) throw periodError("The academic year is not configured in the academic catalog.");
  if (!calendar) throw periodError("The academic calendar is not configured.");
  if (!term) throw periodError("The academic term is not configured.");
  const period = await tx.academicPeriod.findUnique({
    where: { academicYearId_termId: { academicYearId: year.id, termId: term.id } },
  });
  if (!period) throw periodError("No academic period exists for that legacy year and term.");
  assertUsable({ year, calendar, term, period, options });
  return {
    academicPeriodId: period.id,
    academicYear: year.label,
    term: term.name,
  };
}

function assertUsable(input: {
  year: { id: string; available: boolean };
  calendar: { id: string; available: boolean };
  term: { id: string; available: boolean };
  period: { id: string; status: "OPEN" | "CLOSED" };
  options: { existingPeriodId?: string | null; forCreate: boolean };
}) {
  if (input.options.existingPeriodId === input.period.id) return;
  if (!input.year.available) throw periodError("The selected academic year is not available.");
  if (!input.calendar.available)
    throw periodError("The selected academic calendar is not available.");
  if (!input.term.available) throw periodError("The selected academic term is not available.");
  if (input.period.status !== "OPEN") throw periodError("The selected academic period is closed.");
}

export async function listAcademicPeriodsForYear(actor: Actor, academicYearId: string) {
  requireRole(actor, ["ADMIN", "FACULTY"]);
  return prisma.academicPeriod.findMany({
    where: { academicYearId },
    include: {
      academicYear: { select: { id: true, label: true, available: true } },
      term: { include: { calendar: true } },
      _count: { select: { classes: true } },
    },
    orderBy: [{ term: { calendar: { code: "asc" } } }, { term: { sequence: "asc" } }],
  });
}

export async function createAcademicPeriod(actor: Actor, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const input = raw as { academicYearId?: string; termId?: string; status?: string };
  if (!input.academicYearId || !input.termId) {
    throw new Error("Select an academic year and term.");
  }
  const [year, term] = await Promise.all([
    prisma.academicYear.findUnique({ where: { id: input.academicYearId } }),
    prisma.academicTerm.findUnique({ where: { id: input.termId } }),
  ]);
  if (!year) throw new Error("Select a valid academic year.");
  if (!term) throw new Error("Select a valid academic term.");
  const status = input.status === "CLOSED" ? "CLOSED" : "OPEN";
  try {
    return await prisma.$transaction(async (tx) => {
      const period = await tx.academicPeriod.create({
        data: { academicYearId: year.id, termId: term.id, status },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "academic_period.created",
          entityType: "AcademicPeriod",
          entityId: period.id,
          contextJson: { academicYearId: year.id, termId: term.id },
        },
      });
      return period;
    });
  } catch (error) {
    if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
      throw new Error("That academic period already exists.");
    }
    throw error;
  }
}

export async function ensurePeriodsForAcademicYear(actor: Actor, academicYearId: string) {
  const admin = requireRole(actor, "ADMIN");
  const [year, terms] = await Promise.all([
    prisma.academicYear.findUnique({ where: { id: academicYearId } }),
    prisma.academicTerm.findMany({ select: { id: true } }),
  ]);
  if (!year) throw new Error("Academic year not found.");
  const existing = await prisma.academicPeriod.findMany({
    where: { academicYearId },
    select: { termId: true },
  });
  const existingTermIds = new Set(existing.map((period) => period.termId));
  const missing = terms.filter((term) => !existingTermIds.has(term.id));
  if (missing.length) {
    await prisma.$transaction(async (tx) => {
      await tx.academicPeriod.createMany({
        data: missing.map((term) => ({ academicYearId, termId: term.id, status: "OPEN" as const })),
      });
      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "academic_period.seeded",
          entityType: "AcademicYear",
          entityId: academicYearId,
          contextJson: { created: missing.length },
        },
      });
    });
  }
  return { created: missing.length };
}

export async function updateAcademicPeriodStatus(
  actor: Actor,
  periodId: string,
  rawStatus: unknown,
) {
  const admin = requireRole(actor, "ADMIN");
  const status = rawStatus === "CLOSED" ? "CLOSED" : "OPEN";
  return prisma.$transaction(async (tx) => {
    const period = await tx.academicPeriod.findUniqueOrThrow({
      where: { id: periodId },
      include: { term: { select: { calendarId: true } } },
    });
    if (status === "CLOSED") {
      const calendar = await tx.academicCalendar.findFirst({
        where: { id: period.term.calendarId, currentPeriodId: periodId },
        select: { id: true },
      });
      if (calendar) {
        throw new Error("Assign a different current period before closing this period.");
      }
    }
    const updated = await tx.academicPeriod.update({
      where: { id: periodId },
      data: { status },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: status === "OPEN" ? "academic_period.reopened" : "academic_period.closed",
        entityType: "AcademicPeriod",
        entityId: periodId,
      },
    });
    return updated;
  });
}

export async function setCurrentAcademicPeriod(actor: Actor, periodId: string) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const period = await tx.academicPeriod.findUniqueOrThrow({
      where: { id: periodId },
      include: { academicYear: true, term: { include: { calendar: true } } },
    });
    if (period.status !== "OPEN") {
      throw new Error("Only an open academic period can be designated current.");
    }
    const calendarId = period.term.calendarId;
    const [locked] = await tx.$queryRaw<Array<{ id: string; currentPeriodId: string | null }>>(
      Prisma.sql`
        SELECT id, current_period_id AS currentPeriodId
        FROM academic_calendars
        WHERE id = ${calendarId}
        FOR UPDATE
      `,
    );
    if (!locked) throw new Error("Academic calendar not found.");
    await tx.academicCalendar.update({
      where: { id: calendarId },
      data: { currentPeriodId: periodId },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "academic_period.current_set",
        entityType: "AcademicCalendar",
        entityId: calendarId,
        contextJson: {
          periodId,
          previousPeriodId: locked.currentPeriodId,
          academicYear: period.academicYear.label,
          term: period.term.name,
        },
      },
    });
    return {
      calendarId,
      periodId,
      previousPeriodId: locked.currentPeriodId,
      label: `${period.academicYear.label} — ${period.term.name}`,
    };
  });
}

export async function clearCurrentAcademicPeriod(actor: Actor, calendarId: string) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const calendar = await tx.academicCalendar.update({
      where: { id: calendarId },
      data: { currentPeriodId: null },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "academic_period.current_cleared",
        entityType: "AcademicCalendar",
        entityId: calendarId,
      },
    });
    return calendar;
  });
}

export async function deleteAcademicPeriod(actor: Actor, periodId: string) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const period = await tx.academicPeriod.findUniqueOrThrow({
      where: { id: periodId },
      include: {
        term: { select: { calendarId: true } },
        _count: { select: { classes: true } },
      },
    });
    if (period._count.classes > 0) {
      throw new Error(
        "This academic period is referenced by existing classes and cannot be deleted.",
      );
    }
    const current = await tx.academicCalendar.findFirst({
      where: { id: period.term.calendarId, currentPeriodId: periodId },
      select: { id: true },
    });
    if (current) {
      throw new Error("Assign a different current period before deleting this period.");
    }
    await tx.academicPeriod.delete({ where: { id: periodId } });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "academic_period.deleted",
        entityType: "AcademicPeriod",
        entityId: periodId,
      },
    });
    return { id: periodId };
  });
}

export type { AcademicCalendarCode };
