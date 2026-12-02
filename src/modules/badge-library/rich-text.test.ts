import { describe, expect, it } from "vitest";

import {
  looksLikeHtml,
  plainTextToHtml,
  richTextToPlainText,
  sanitizeRichText,
  validateRichTextField,
} from "./rich-text";

describe("rich text sanitization", () => {
  it("keeps supported formatting while removing scripts and event handlers", () => {
    const result = sanitizeRichText(
      '<h2 onclick="alert(1)">Skills</h2><p style="color: #b42318; position: fixed">Safe <strong>bold</strong><script>alert(2)</script></p>',
    );
    expect(result).toContain("<h2>Skills</h2>");
    expect(result).toContain("color:#b42318");
    expect(result).toContain("<strong>bold</strong>");
    expect(result).not.toContain("script");
    expect(result).not.toContain("onclick");
    expect(result).not.toContain("position");
  });

  it("allows only approved font family and size styles", () => {
    const safe = sanitizeRichText(
      '<p><span style="font-family: Georgia; font-size: 24px">Safe</span></p>',
    );
    expect(safe).toContain("font-family:Georgia");
    expect(safe).toContain("font-size:24px");
    const unsafe = sanitizeRichText(
      '<p><span style="font-family: Evil Font; font-size: expression(alert(1))">Unsafe</span></p>',
    );
    expect(unsafe).not.toContain("Evil Font");
    expect(unsafe).not.toContain("expression");
  });

  it("removes unsafe link protocols and hardens external links", () => {
    expect(sanitizeRichText('<p><a href="javascript:alert(1)">bad</a></p>')).not.toContain(
      "javascript:",
    );
    const external = sanitizeRichText('<p><a href="https://example.test">good</a></p>');
    expect(external).toContain('rel="noopener noreferrer"');
    expect(external).toContain('target="_blank"');
  });

  it("preserves plain text without treating it as markup", () => {
    const value = "Build and test a working application";
    expect(looksLikeHtml(value)).toBe(false);
    expect(sanitizeRichText(value)).toBe(value);
    expect(richTextToPlainText(value)).toBe(value);
  });

  it("projects rich text to safe plain text for credentials", () => {
    const value =
      "<h2>Competencies</h2><ul><li>Debugging &amp; testing</li><li>Version control</li></ul>";
    expect(richTextToPlainText(value)).toBe("Competencies\nDebugging & testing\nVersion control");
  });

  it("converts legacy plain text for the editor and validates text length", () => {
    expect(plainTextToHtml("First line\nSecond line")).toBe("<p>First line<br>Second line</p>");
    expect(() =>
      validateRichTextField("<p><strong>short</strong></p>", {
        label: "Criteria",
        min: 10,
        max: 100,
      }),
    ).toThrow(/at least 10/);
  });
});
