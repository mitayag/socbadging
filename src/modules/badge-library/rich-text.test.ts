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

  it("preserves color, highlight, alignment, indentation and tables while rejecting unsafe CSS", () => {
    const result = sanitizeRichText(
      [
        '<p style="text-align: center; position: fixed">',
        '<span style="color: #b42318; font-size: 24px">Red</span>',
        '<mark data-color="#fef08a" style="background-color: #fef08a; behavior: url(x)">Marked</mark>',
        "</p>",
        '<ul><li style="margin-left: 2em">Nested</li></ul>',
        '<table style="width: expression(alert(1))"><tbody><tr><th colspan="2">Head</th></tr>',
        '<tr><td style="background-color: #bfdbfe">Cell</td></tr></tbody></table>',
      ].join(""),
    );
    expect(result).toContain('style="text-align:center"');
    expect(result).toContain("color:#b42318");
    expect(result).toContain("font-size:24px");
    expect(result).toContain("background-color:#fef08a");
    expect(result).toContain("margin-left:2em");
    expect(result).toContain('<th colspan="2">Head</th>');
    expect(result).toContain("background-color:#bfdbfe");
    expect(result).not.toContain("position");
    expect(result).not.toContain("behavior");
    expect(result).not.toContain("expression");
    expect(result).not.toContain("url(");
  });

  it("removes script elements, embedded content, event handlers and unsafe URLs", () => {
    const result = sanitizeRichText(
      '<p onclick="steal()">Safe</p><script>alert(1)</script><iframe src="https://evil.test"></iframe><embed src="data:text/html,x"><a href="javascript:alert(1)">bad</a><a href="data:text/html,x">data</a>',
    );
    expect(result).toContain("Safe");
    expect(result).not.toMatch(/script|iframe|embed|onclick|javascript:|data:/i);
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
