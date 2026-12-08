export type AcademicCalendarCode = "SEMESTRAL" | "TRIMESTRAL";

export type CanonicalTermDefinition = {
  name: string;
  sequence: number;
  available: boolean;
  aliases: readonly string[];
};

export type CanonicalCalendarDefinition = {
  code: AcademicCalendarCode;
  name: string;
  terms: readonly CanonicalTermDefinition[];
};

export const CANONICAL_ACADEMIC_CALENDARS: readonly CanonicalCalendarDefinition[] = [
  {
    code: "SEMESTRAL",
    name: "Semestral",
    terms: [
      {
        name: "1st Semester",
        sequence: 1,
        available: true,
        aliases: ["FIRST SEMESTER", "1ST SEMESTER", "1ST SEM", "FIRST SEM", "SEMESTER 1", "SEM 1"],
      },
      {
        name: "2nd Semester",
        sequence: 2,
        available: true,
        aliases: [
          "SECOND SEMESTER",
          "2ND SEMESTER",
          "2ND SEM",
          "SECOND SEM",
          "SEMESTER 2",
          "SEM 2",
        ],
      },
      {
        name: "Summer / Midyear",
        sequence: 3,
        available: false,
        aliases: ["SUMMER", "MIDYEAR", "MID YEAR", "SUMMER MIDYEAR", "SUMMER / MIDYEAR"],
      },
    ],
  },
  {
    code: "TRIMESTRAL",
    name: "Trimestral",
    terms: [
      {
        name: "1st Trimester",
        sequence: 1,
        available: true,
        aliases: [
          "FIRST TRIMESTER",
          "1ST TRIMESTER",
          "1ST TRIM",
          "FIRST TRIM",
          "TRIMESTER 1",
          "TRIM 1",
        ],
      },
      {
        name: "2nd Trimester",
        sequence: 2,
        available: true,
        aliases: [
          "SECOND TRIMESTER",
          "2ND TRIMESTER",
          "2ND TRIM",
          "SECOND TRIM",
          "TRIMESTER 2",
          "TRIM 2",
        ],
      },
      {
        name: "3rd Trimester",
        sequence: 3,
        available: true,
        aliases: [
          "THIRD TRIMESTER",
          "3RD TRIMESTER",
          "3RD TRIM",
          "THIRD TRIM",
          "TRIMESTER 3",
          "TRIM 3",
        ],
      },
    ],
  },
] as const;

export function normalizeTermLabel(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[.\-_/–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const legacyTermMap = new Map<string, { calendarCode: AcademicCalendarCode; termName: string }>();
for (const calendar of CANONICAL_ACADEMIC_CALENDARS) {
  for (const term of calendar.terms) {
    for (const alias of term.aliases) {
      legacyTermMap.set(normalizeTermLabel(alias), {
        calendarCode: calendar.code,
        termName: term.name,
      });
    }
  }
}

/**
 * Resolves only unambiguous legacy term labels. Values such as "First",
 * "Automated" or "Controlled Acceptance" intentionally return null so callers
 * never guess a calendar or term.
 */
export function resolveLegacyAcademicTerm(
  value: string,
): { calendarCode: AcademicCalendarCode; termName: string } | null {
  return legacyTermMap.get(normalizeTermLabel(value)) ?? null;
}

export function findCanonicalTerm(
  calendarCode: string,
  termName: string,
): CanonicalTermDefinition | null {
  return (
    CANONICAL_ACADEMIC_CALENDARS.find((calendar) => calendar.code === calendarCode)?.terms.find(
      (term) => term.name === termName,
    ) ?? null
  );
}
