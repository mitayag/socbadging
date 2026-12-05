import sanitizeHtml from "sanitize-html";

const blockTags = ["p", "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "table"];

const allowedTags = [
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "strike",
  "span",
  "mark",
  "ul",
  "ol",
  "li",
  "blockquote",
  "a",
  "br",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "colgroup",
  "col",
];

const allowedAttributes: sanitizeHtml.IOptions["allowedAttributes"] = {
  a: ["href", "target", "rel"],
  span: ["style"],
  mark: ["style", "data-color"],
  p: ["style"],
  h1: ["style"],
  h2: ["style"],
  h3: ["style"],
  h4: ["style"],
  li: ["style"],
  table: ["style"],
  th: ["colspan", "rowspan", "style"],
  td: ["colspan", "rowspan", "style"],
  col: ["span", "style"],
};

const allowedStyles: sanitizeHtml.IOptions["allowedStyles"] = {
  "*": {
    color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^hsla?\([\d\s.,%]+\)$/i],
    "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^hsla?\([\d\s.,%]+\)$/i],
    "text-align": [/^(left|right|center|justify)$/i],
    "margin-left": [/^\d{1,2}(px|em|rem)$/i],
    "font-family": [/^(Arial|Georgia|Times New Roman|Verdana)$/i],
    "font-size": [/^\d{1,2}(px|pt|em|rem)$/i],
  },
};

export function looksLikeHtml(value: string) {
  return /<(?:p|h[1-6]|ul|ol|li|strong|b|em|i|u|s|strike|span|mark|a|table|thead|tbody|tr|th|td|blockquote|br|hr)\b/i.test(
    value,
  );
}

function safeLink(tagName: string, attributes: Record<string, string>) {
  const href = attributes.href?.trim() ?? "";
  if (!href || /^(?:javascript|data|vbscript):/i.test(href)) {
    return { tagName, attribs: {} };
  }
  const external = /^https?:\/\//i.test(href);
  return {
    tagName,
    attribs: {
      href,
      ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
    },
  };
}

export function sanitizeRichText(value: string) {
  const trimmed = value.trim();
  if (!looksLikeHtml(trimmed)) return trimmed;
  return sanitizeHtml(trimmed, {
    allowedTags,
    allowedAttributes,
    allowedStyles,
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesAppliedToAttributes: ["href"],
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    transformTags: {
      a: safeLink,
      b: "strong",
      i: "em",
      strike: "s",
    },
  }).trim();
}

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function richTextToPlainText(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!looksLikeHtml(trimmed)) return trimmed;
  const withBreaks = trimmed
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|h[1-6]|li|tr|blockquote|div)>/gi, "\n");
  const text = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return decodeEntities(text)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function plainTextToHtml(value: string) {
  const trimmed = decodeEntities(value.trim());
  if (!trimmed) return "<p></p>";
  return trimmed
    .split(/\n{2,}/)
    .map((paragraph) => {
      const escaped = paragraph
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
      return `<p>${escaped.replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
}

export function richTextLength(value: string) {
  return richTextToPlainText(value).length;
}

export function validateRichTextField(
  value: string,
  options: { label: string; min: number; max: number },
) {
  const sanitized = sanitizeRichText(value);
  const length = richTextLength(sanitized);
  if (length < options.min) {
    throw new Error(`${options.label} must contain at least ${options.min} characters.`);
  }
  if (length > options.max) {
    throw new Error(`${options.label} must contain at most ${options.max} characters.`);
  }
  return sanitized;
}

export const richTextBlockTags = blockTags;
