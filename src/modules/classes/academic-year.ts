export const ACADEMIC_YEAR_MESSAGE = "Enter two consecutive four-digit years, such as 2026-2027.";

// Hyphen, en dash (\u2013) and em dash (\u2014), with optional surrounding whitespace.
export const ACADEMIC_YEAR_PATTERN = "^\\d{4}\\s*[-\u2013\u2014]\\s*\\d{4}$";

const ACADEMIC_YEAR_PARTS = /^(\d{4})\s*[-\u2013\u2014]\s*(\d{4})$/;

/**
 * Parses and normalizes an academic year to the canonical `YYYY-YYYY` form.
 *
 * Returns `null` when the value is not two consecutive four-digit years.
 * Accepts hyphen, en dash and em dash separators plus surrounding whitespace.
 */
export function normalizeAcademicYear(value: string): string | null {
  const match = ACADEMIC_YEAR_PARTS.exec(value.trim());
  if (!match) return null;

  const [, start, end] = match;
  if (Number(end) !== Number(start) + 1) return null;

  return `${start}-${end}`;
}

export function isValidAcademicYear(value: string): boolean {
  return normalizeAcademicYear(value) !== null;
}
