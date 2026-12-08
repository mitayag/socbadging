import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";

import { normalizeAcademicYear } from "@/modules/classes/academic-year";
import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  CANONICAL_ACADEMIC_CALENDARS,
  type AcademicCalendarCode,
} from "@/modules/academic-catalog/academic-calendar-shared";

export const academicCatalogPageSizes = [10, 25, 50] as const;
export type AcademicCatalogPageSize = (typeof academicCatalogPageSizes)[number];
export type AcademicYearSort = "label" | "start" | "availability" | "updated";

const formBoolean = z.preprocess(
  (value) => value === true || value === "true" || value === "1",
  z.boolean(),
);
const startYearSchema = z.coerce.number().int().min(1900).max(2999);
const calendarSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_]+$/, "Use letters, digits or underscores.")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(100),
});
const termSchema = z.object({
  calendarId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(100),
  sequence: z.coerce.number().int().min(1).max(20),
  available: formBoolean.default(true),
});
const availabilitySchema = formBoolean;

function normalizeUniqueConflict(error: unknown, message: string) {
  if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
    return new Error(message);
  }
  return error;
}

function yearOrderBy(sort: AcademicYearSort): Prisma.AcademicYearOrderByWithRelationInput[] {
  if (sort === "start") return [{ startYear: "desc" }, { id: "asc" }];
  if (sort === "availability") return [{ available: "desc" }, { label: "desc" }, { id: "asc" }];
  if (sort === "updated") return [{ updatedAt: "desc" }, { id: "desc" }];
  return [{ label: "desc" }, { id: "asc" }];
}

export async function listAcademicYears(
  actor: Actor,
  options: {
    query?: string;
    available?: boolean;
    sort?: AcademicYearSort;
    page?: number;
    pageSize?: AcademicCatalogPageSize;
  } = {},
) {
  requireRole(actor, "ADMIN");
  const pageSize = academicCatalogPageSizes.includes(options.pageSize ?? 10)
    ? (options.pageSize ?? 10)
    : 10;
  const query = options.query?.trim() ?? "";
  const where: Prisma.AcademicYearWhereInput = {
    ...(options.available === undefined ? {} : { available: options.available }),
    ...(query ? { label: { contains: query } } : {}),
  };
  const total = await prisma.academicYear.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, options.page ?? 1), pageCount);
  const items = await prisma.academicYear.findMany({
    where,
    include: {
      _count: { select: { periods: true } },
      periods: { select: { id: true, _count: { select: { classes: true } } } },
    },
    orderBy: yearOrderBy(options.sort ?? "label"),
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    items,
    page,
    pageSize,
    pageCount,
    total,
    hasNext: page < pageCount,
    hasPrevious: page > 1,
  };
}

export async function listAcademicYearOptions(actor: Actor) {
  requireRole(actor, ["ADMIN", "FACULTY"]);
  return prisma.academicYear.findMany({
    select: { id: true, label: true, available: true, startYear: true, endYear: true },
    orderBy: [{ label: "desc" }, { id: "asc" }],
  });
}

export async function getAcademicYear(actor: Actor, academicYearId: string) {
  requireRole(actor, "ADMIN");
  const [year, calendars] = await Promise.all([
    prisma.academicYear.findUniqueOrThrow({
      where: { id: academicYearId },
      include: {
        periods: {
          include: {
            term: { include: { calendar: true } },
            _count: { select: { classes: true } },
          },
          orderBy: [{ term: { calendar: { code: "asc" } } }, { term: { sequence: "asc" } }],
        },
      },
    }),
    prisma.academicCalendar.findMany({
      select: { id: true, code: true, name: true, currentPeriodId: true },
      orderBy: [{ code: "asc" }],
    }),
  ]);
  return { year, calendars };
}

export async function createAcademicYear(actor: Actor, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const startYear = startYearSchema.parse(
    typeof raw === "object" && raw ? (raw as { startYear?: unknown }).startYear : raw,
  );
  const endYear = startYear + 1;
  const label = normalizeAcademicYear(`${startYear}-${endYear}`);
  if (!label) throw new Error("Academic years must be consecutive four-digit years.");
  try {
    return await prisma.$transaction(async (tx) => {
      const year = await tx.academicYear.create({
        data: { startYear, endYear, label },
      });
      const terms = await tx.academicTerm.findMany({ select: { id: true } });
      if (terms.length) {
        await tx.academicPeriod.createMany({
          data: terms.map((term) => ({
            academicYearId: year.id,
            termId: term.id,
            status: "OPEN" as const,
          })),
        });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "academic_year.created",
          entityType: "AcademicYear",
          entityId: year.id,
          contextJson: { label },
        },
      });
      return year;
    });
  } catch (error) {
    throw normalizeUniqueConflict(error, "An academic year with this range already exists.");
  }
}

export async function updateAcademicYear(actor: Actor, academicYearId: string, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const startYear = startYearSchema.parse(
    typeof raw === "object" && raw ? (raw as { startYear?: unknown }).startYear : raw,
  );
  const endYear = startYear + 1;
  const label = normalizeAcademicYear(`${startYear}-${endYear}`);
  if (!label) throw new Error("Academic years must be consecutive four-digit years.");
  try {
    return await prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM academic_years WHERE id = ${academicYearId} FOR UPDATE
      `);
      if (!locked) throw new Error("Academic year not found.");
      const periods = await tx.academicPeriod.findMany({
        where: { academicYearId },
        select: { id: true, _count: { select: { classes: true } } },
      });
      if (periods.some((period) => period._count.classes > 0)) {
        throw new Error(
          "This academic year is referenced by existing classes and cannot be changed.",
        );
      }
      const current = periods.length
        ? await tx.academicCalendar.findFirst({
            where: { currentPeriodId: { in: periods.map((period) => period.id) } },
            select: { id: true },
          })
        : null;
      if (current) {
        throw new Error(
          "Clear the current period designation for this academic year before changing it.",
        );
      }
      const year = await tx.academicYear.update({
        where: { id: academicYearId },
        data: { startYear, endYear, label },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "academic_year.updated",
          entityType: "AcademicYear",
          entityId: academicYearId,
          contextJson: { label },
        },
      });
      return year;
    });
  } catch (error) {
    throw normalizeUniqueConflict(error, "An academic year with this range already exists.");
  }
}

export async function setAcademicYearAvailability(
  actor: Actor,
  academicYearId: string,
  raw: unknown,
) {
  const admin = requireRole(actor, "ADMIN");
  const available = availabilitySchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const year = await tx.academicYear.update({
      where: { id: academicYearId },
      data: { available },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: available ? "academic_year.reopened" : "academic_year.closed",
        entityType: "AcademicYear",
        entityId: academicYearId,
      },
    });
    return year;
  });
}

export async function deleteAcademicYear(actor: Actor, academicYearId: string) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const [year] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM academic_years WHERE id = ${academicYearId} FOR UPDATE
    `);
    if (!year) throw new Error("Academic year not found.");

    const periods = await tx.academicPeriod.findMany({
      where: { academicYearId },
      select: { id: true, _count: { select: { classes: true } } },
    });
    if (periods.some((period) => period._count.classes > 0)) {
      throw new Error(
        "This academic year is referenced by existing classes and cannot be deleted.",
      );
    }
    const periodIds = periods.map((period) => period.id);
    if (periodIds.length) {
      const current = await tx.academicCalendar.findFirst({
        where: { currentPeriodId: { in: periodIds } },
        select: { id: true },
      });
      if (current) {
        throw new Error(
          "Clear the current period designation for this academic year before deleting it.",
        );
      }
    }
    await tx.academicPeriod.deleteMany({ where: { academicYearId } });
    await tx.academicYear.delete({ where: { id: academicYearId } });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "academic_year.deleted",
        entityType: "AcademicYear",
        entityId: academicYearId,
      },
    });
    return { id: academicYearId };
  });
}

export async function listAcademicCalendars(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.academicCalendar.findMany({
    include: {
      terms: {
        include: {
          _count: { select: { periods: true } },
          periods: {
            select: {
              id: true,
              status: true,
              _count: { select: { classes: true } },
            },
          },
        },
        orderBy: [{ sequence: "asc" }, { name: "asc" }],
      },
      currentPeriod: {
        include: {
          academicYear: { select: { id: true, label: true } },
          term: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: [{ code: "asc" }],
  });
}

export async function listAcademicCalendarOptions(actor: Actor) {
  requireRole(actor, ["ADMIN", "FACULTY"]);
  return prisma.academicCalendar.findMany({
    include: {
      currentPeriod: {
        include: {
          academicYear: { select: { id: true, label: true } },
          term: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: [{ code: "asc" }],
  });
}

export async function createAcademicCalendar(actor: Actor, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const input = calendarSchema.parse(raw);
  try {
    return await prisma.$transaction(async (tx) => {
      const calendar = await tx.academicCalendar.create({ data: input });
      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "academic_calendar.created",
          entityType: "AcademicCalendar",
          entityId: calendar.id,
          contextJson: { code: calendar.code },
        },
      });
      return calendar;
    });
  } catch (error) {
    throw normalizeUniqueConflict(error, "A calendar with this identifier already exists.");
  }
}

export async function setAcademicCalendarAvailability(
  actor: Actor,
  calendarId: string,
  raw: unknown,
) {
  const admin = requireRole(actor, "ADMIN");
  const available = availabilitySchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const calendar = await tx.academicCalendar.update({
      where: { id: calendarId },
      data: { available },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: available ? "academic_calendar.reopened" : "academic_calendar.closed",
        entityType: "AcademicCalendar",
        entityId: calendarId,
      },
    });
    return calendar;
  });
}

export async function listAcademicTermOptions(actor: Actor) {
  requireRole(actor, ["ADMIN", "FACULTY"]);
  return prisma.academicTerm.findMany({
    include: { calendar: { select: { id: true, code: true, name: true, available: true } } },
    orderBy: [{ calendar: { code: "asc" } }, { sequence: "asc" }, { name: "asc" }],
  });
}

export async function createAcademicTerm(actor: Actor, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const input = termSchema.parse(raw);
  const calendar = await prisma.academicCalendar.findUnique({
    where: { id: input.calendarId },
    select: { id: true },
  });
  if (!calendar) throw new Error("Select a valid academic calendar.");
  try {
    return await prisma.$transaction(async (tx) => {
      const term = await tx.academicTerm.create({
        data: {
          calendarId: input.calendarId,
          name: input.name,
          sequence: input.sequence,
          available: input.available,
        },
      });
      const years = await tx.academicYear.findMany({ select: { id: true } });
      if (years.length) {
        await tx.academicPeriod.createMany({
          data: years.map((year) => ({
            academicYearId: year.id,
            termId: term.id,
            status: "OPEN" as const,
          })),
        });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "academic_term.created",
          entityType: "AcademicTerm",
          entityId: term.id,
          contextJson: { calendarId: input.calendarId, name: term.name },
        },
      });
      return term;
    });
  } catch (error) {
    throw normalizeUniqueConflict(
      error,
      "A term with this name or sequence already exists for the academic calendar.",
    );
  }
}

export async function updateAcademicTerm(actor: Actor, termId: string, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const input = termSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.academicTerm.findUniqueOrThrow({
      where: { id: termId },
      include: {
        periods: { select: { id: true, _count: { select: { classes: true } } } },
      },
    });
    if (input.calendarId !== existing.calendarId) {
      throw new Error("The academic calendar of an existing term cannot be changed.");
    }
    const referenced =
      existing.periods.some((period) => period._count.classes > 0) ||
      Boolean(
        await tx.academicCalendar.findFirst({
          where: {
            currentPeriodId: { in: existing.periods.map((period) => period.id) },
          },
          select: { id: true },
        }),
      );
    if (referenced && (input.name !== existing.name || input.sequence !== existing.sequence)) {
      throw new Error(
        "This term is referenced by classes or a current period. Only its availability can be changed.",
      );
    }
    let term;
    try {
      term = await tx.academicTerm.update({
        where: { id: termId },
        data: {
          name: input.name,
          sequence: input.sequence,
          available: input.available,
        },
      });
    } catch (error) {
      throw normalizeUniqueConflict(
        error,
        "A term with this name or sequence already exists for the academic calendar.",
      );
    }
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "academic_term.updated",
        entityType: "AcademicTerm",
        entityId: termId,
        contextJson: { name: term.name, sequence: term.sequence },
      },
    });
    return term;
  });
}

export async function setAcademicTermAvailability(actor: Actor, termId: string, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const available = availabilitySchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const term = await tx.academicTerm.update({
      where: { id: termId },
      data: { available },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: available ? "academic_term.reopened" : "academic_term.closed",
        entityType: "AcademicTerm",
        entityId: termId,
      },
    });
    return term;
  });
}

/**
 * Idempotent initialization for the supported calendar and term definitions.
 * It never designates a current period and never rewrites class records.
 */
export async function ensureAcademicCatalogSeeded() {
  return prisma.$transaction(async (tx) => {
    const calendarIds = new Map<string, string>();
    const termIds = new Map<string, string>();
    for (const calendar of CANONICAL_ACADEMIC_CALENDARS) {
      const calendarRecord = await tx.academicCalendar.upsert({
        where: { code: calendar.code },
        create: { code: calendar.code, name: calendar.name, available: true },
        update: { name: calendar.name },
      });
      calendarIds.set(calendar.code, calendarRecord.id);
      for (const term of calendar.terms) {
        const termRecord = await tx.academicTerm.upsert({
          where: {
            calendarId_name: { calendarId: calendarRecord.id, name: term.name },
          },
          create: {
            calendarId: calendarRecord.id,
            name: term.name,
            sequence: term.sequence,
            available: term.available,
          },
          update: { sequence: term.sequence },
        });
        termIds.set(`${calendar.code}:${term.name}`, termRecord.id);
      }
    }

    const year = await tx.academicYear.upsert({
      where: { label: "2026-2027" },
      create: { startYear: 2026, endYear: 2027, label: "2026-2027", available: true },
      update: {},
    });

    const years = await tx.academicYear.findMany({ select: { id: true } });
    let periodCount = 0;
    for (const yearRecord of years) {
      for (const termId of termIds.values()) {
        await tx.academicPeriod.upsert({
          where: {
            academicYearId_termId: { academicYearId: yearRecord.id, termId },
          },
          create: { academicYearId: yearRecord.id, termId, status: "OPEN" },
          update: {},
        });
        periodCount += 1;
      }
    }

    return {
      calendars: calendarIds.size,
      terms: termIds.size,
      years: years.length,
      periods: periodCount,
      bootstrappedYear: year.label,
    };
  });
}

export type { AcademicCalendarCode };
