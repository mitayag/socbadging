import { sanitizeRichText } from "@/modules/badge-library/rich-text";

export type IssuanceDisplayContent = {
  description: string;
  criteria: string;
};

/**
 * Resolves sanitized rich-text for display from the badge template linked to an issuance.
 * The snapshot's `templateUpdatedAt` must still match the template so an edited class-created
 * template cannot retroactively change a historical credential's presentation. Shared badge
 * templates are immutable and therefore match for their issued history.
 */
export function resolveIssuanceDisplayContent(input: {
  template?: { description: string; criteria: string; updatedAt: Date } | null;
  snapshotTemplateUpdatedAt: string;
}): IssuanceDisplayContent | undefined {
  if (!input.template) return undefined;
  const snapshotTime = Date.parse(input.snapshotTemplateUpdatedAt);
  if (!Number.isFinite(snapshotTime)) return undefined;
  if (input.template.updatedAt.getTime() !== snapshotTime) return undefined;
  return {
    description: sanitizeRichText(input.template.description),
    criteria: sanitizeRichText(input.template.criteria),
  };
}
