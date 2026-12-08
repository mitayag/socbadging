import type { Locator, Page } from "@playwright/test";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Selects a course from the reusable HF-04 searchable course combobox. The
 * combobox filters by course code or title, so callers pass the unique course
 * code used by their fixture.
 */
export async function chooseCourse(scope: Page | Locator, label: string, search: string) {
  const combobox = scope.getByRole("combobox", { name: label });
  await combobox.click();
  await combobox.fill(search);
  const option = scope.getByRole("option", { name: new RegExp(escapeRegExp(search)) }).first();
  await option.click();
}
