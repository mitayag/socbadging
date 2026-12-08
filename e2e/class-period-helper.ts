import type { Locator, Page } from "@playwright/test";

export async function selectAcademicPeriod(
  scope: Page | Locator,
  options: { calendar?: string; year?: string; term?: string } = {},
) {
  const calendar = options.calendar ?? "Semestral (SEMESTRAL)";
  const year = options.year ?? "2026-2027";
  const term = options.term ?? "1st Semester";
  await scope.getByLabel("Academic Calendar").selectOption({ label: calendar });
  await scope.getByLabel("Academic Year").selectOption({ label: year });
  await scope.getByLabel("Academic Term").selectOption({ label: term });
}
