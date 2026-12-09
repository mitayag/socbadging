import { describe, expect, it } from "vitest";

import { resolveIssuanceDisplayContent } from "./display-content";

const listHtml =
  "<p>Intro paragraph.</p><ul><li>First</li><li>Second</li></ul><ol><li>Step one</li></ol>";

describe("issuance display content", () => {
  it("returns sanitized rich text when the template still matches the issuance snapshot", () => {
    const updatedAt = new Date("2026-12-09T10:00:00.000Z");
    const result = resolveIssuanceDisplayContent({
      template: { description: listHtml, criteria: listHtml, updatedAt },
      snapshotTemplateUpdatedAt: updatedAt.toISOString(),
    });
    expect(result?.description).toContain("<ul>");
    expect(result?.description).toContain("<li>First</li>");
    expect(result?.criteria).toContain("<ol>");
  });

  it("does not expose a template edited after issuance", () => {
    const result = resolveIssuanceDisplayContent({
      template: {
        description: listHtml,
        criteria: listHtml,
        updatedAt: new Date("2026-12-09T10:05:00.000Z"),
      },
      snapshotTemplateUpdatedAt: "2026-12-09T10:00:00.000Z",
    });
    expect(result).toBeUndefined();
  });

  it("rejects an unparseable snapshot timestamp", () => {
    const result = resolveIssuanceDisplayContent({
      template: {
        description: "Safe",
        criteria: "Safe",
        updatedAt: new Date("2026-12-09T10:00:00.000Z"),
      },
      snapshotTemplateUpdatedAt: "not-a-date",
    });
    expect(result).toBeUndefined();
  });

  it("sanitizes stored markup before display", () => {
    const updatedAt = new Date("2026-12-09T10:00:00.000Z");
    const result = resolveIssuanceDisplayContent({
      template: {
        description: '<p onclick="x()">Safe</p><script>alert(1)</script><ul><li>A</li></ul>',
        criteria: '<ul><li onmouseover="x()">Criteria</li></ul>',
        updatedAt,
      },
      snapshotTemplateUpdatedAt: updatedAt.toISOString(),
    });
    expect(result?.description).toContain("<ul>");
    expect(result?.description).not.toMatch(/script|onclick/i);
    expect(result?.criteria).not.toContain("onmouseover");
  });
});
