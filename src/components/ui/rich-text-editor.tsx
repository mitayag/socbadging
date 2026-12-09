"use client";

import { Extension } from "@tiptap/core";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import { Table } from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TextAlign from "@tiptap/extension-text-align";
import { FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Columns3,
  Eraser,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link as LinkIcon,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Palette,
  Redo2,
  Rows3,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  looksLikeHtml,
  plainTextToHtml,
  sanitizeRichText,
} from "@/modules/badge-library/rich-text";

const FONT_FAMILIES = ["Arial", "Georgia", "Times New Roman", "Verdana"];
const FONT_SIZES = ["12px", "14px", "16px", "18px", "20px", "24px", "28px", "32px"];

const TEXT_COLORS = [
  "#163a63",
  "#1f2937",
  "#b42318",
  "#b45309",
  "#0f766e",
  "#1d4ed8",
  "#7c3aed",
  "#ffffff",
];
const HIGHLIGHT_COLORS = ["#fef08a", "#bbf7d0", "#bfdbfe", "#fecaca", "#e9d5ff", "#fed7aa"];

const Indent = Extension.create({
  name: "indent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indent: {
            default: null,
            parseHTML: (element) => element.style.marginLeft || null,
            renderHTML: (attributes) =>
              attributes.indent ? { style: `margin-left: ${attributes.indent}` } : {},
          },
        },
      },
    ];
  },
});

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className={`rich-text-tool${active ? " active" : ""}`}
      disabled={disabled}
      onClick={onClick}
      onMouseDown={(event) => event.preventDefault()}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <span aria-hidden="true" className="rich-text-divider" />;
}

function normalizeColor(value: string | undefined, fallback: string) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function ColorControl({
  label,
  value,
  presets,
  onSelect,
  allowClear,
  onClear,
  icon,
}: {
  label: string;
  value: string;
  presets: string[];
  onSelect: (color: string) => void;
  allowClear?: boolean;
  onClear?: () => void;
  icon: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="rich-text-color" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label}
        className="rich-text-tool rich-text-color-trigger"
        onClick={() => setOpen((current) => !current)}
        onMouseDown={(event) => event.preventDefault()}
        title={label}
        type="button"
      >
        {icon}
        <span aria-hidden="true" className="rich-text-color-swatch" style={{ background: value }} />
      </button>
      {open ? (
        <div className="rich-text-color-menu" role="group" aria-label={`${label} presets`}>
          {presets.map((preset) => (
            <button
              aria-label={`${label} ${preset}`}
              className="rich-text-swatch"
              key={preset}
              onClick={() => {
                onSelect(preset);
                setOpen(false);
              }}
              onMouseDown={(event) => event.preventDefault()}
              style={{ background: preset }}
              title={`${label} ${preset}`}
              type="button"
            />
          ))}
          <label className="rich-text-color-custom" title={`Custom ${label.toLowerCase()}`}>
            <input
              aria-label={`Custom ${label.toLowerCase()}`}
              onChange={(event) => onSelect(event.target.value)}
              type="color"
              value={value}
            />
          </label>
          {allowClear ? (
            <button
              aria-label={`Remove ${label.toLowerCase()}`}
              className="rich-text-tool rich-text-swatch-clear"
              onClick={() => {
                onClear?.();
                setOpen(false);
              }}
              onMouseDown={(event) => event.preventDefault()}
              title={`Remove ${label.toLowerCase()}`}
              type="button"
            >
              <Trash2 aria-hidden="true" size={14} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function RichTextEditor({
  name,
  label,
  defaultValue,
  hint,
}: {
  name: string;
  label: string;
  defaultValue: string;
  hint?: string;
}) {
  const initialHtml = looksLikeHtml(defaultValue ?? "")
    ? sanitizeRichText(defaultValue ?? "")
    : plainTextToHtml(defaultValue ?? "");
  const [html, setHtml] = useState(initialHtml);
  const [preview, setPreview] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
        },
      }),
      TextStyle,
      FontFamily.configure({ types: ["textStyle"] }),
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Indent,
    ],
    content: initialHtml,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "rich-text-content",
        "aria-label": label,
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor: current }) => setHtml(current.getHTML()),
  });

  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const textStyle =
        (current?.getAttributes("textStyle") as {
          fontFamily?: string;
          fontSize?: string;
          color?: string;
        }) ?? {};
      return {
        bold: current?.isActive("bold") ?? false,
        italic: current?.isActive("italic") ?? false,
        underline: current?.isActive("underline") ?? false,
        strike: current?.isActive("strike") ?? false,
        h1: current?.isActive("heading", { level: 1 }) ?? false,
        h2: current?.isActive("heading", { level: 2 }) ?? false,
        h3: current?.isActive("heading", { level: 3 }) ?? false,
        bullet: current?.isActive("bulletList") ?? false,
        ordered: current?.isActive("orderedList") ?? false,
        link: current?.isActive("link") ?? false,
        highlight: current?.isActive("highlight") ?? false,
        highlightColor: (current?.getAttributes("highlight").color as string) ?? "",
        left: current?.isActive({ textAlign: "left" }) ?? false,
        center: current?.isActive({ textAlign: "center" }) ?? false,
        right: current?.isActive({ textAlign: "right" }) ?? false,
        justify: current?.isActive({ textAlign: "justify" }) ?? false,
        table: current?.isActive("table") ?? false,
        fontFamily: textStyle.fontFamily ?? "",
        fontSize: textStyle.fontSize ?? "",
        color: textStyle.color ?? "",
        canUndo: current?.can().undo() ?? false,
        canRedo: current?.can().redo() ?? false,
      };
    },
  });

  function setLink() {
    if (!editor) return;
    const previous = (editor.getAttributes("link").href as string | undefined) ?? "";
    const url = window.prompt("Link URL (https://, mailto:, or /path)", previous);
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    if (!/^(https?:\/\/|mailto:|\/)/i.test(trimmed)) {
      window.alert("Use an http(s), mailto, or root-relative link.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
  }

  function changeIndent(direction: -2 | 2) {
    if (!editor) return;
    const type = editor.isActive("heading") ? "heading" : "paragraph";
    const current = Number.parseInt(String(editor.getAttributes(type).indent ?? "0"), 10) || 0;
    const next = Math.max(0, Math.min(6, current + direction));
    editor
      .chain()
      .focus()
      .updateAttributes(type, { indent: next ? `${next}em` : null })
      .run();
  }

  const textColor = normalizeColor(active?.color, "#163a63");
  const highlightColor = normalizeColor(active?.highlightColor, "#fef08a");
  const fontFamilyValue = active?.fontFamily ?? "";
  const fontSizeValue = active?.fontSize ?? "";

  return (
    <div className="field full rich-text-field">
      <span className="rich-text-label">{label}</span>
      <input name={name} type="hidden" value={html} readOnly />
      <div className="rich-text-toolbar" role="toolbar" aria-label="Formatting toolbar">
        <ToolButton
          active={active?.bold}
          label="Bold"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.italic}
          label="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.underline}
          label="Underline"
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <Underline aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.strike}
          label="Strikethrough"
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <Strikethrough aria-hidden="true" size={16} />
        </ToolButton>

        <ToolbarDivider />

        <label className="rich-text-select" title="Font family">
          <span className="visually-hidden">Font family</span>
          <select
            aria-label="Font family"
            onChange={(event) =>
              event.target.value
                ? editor?.chain().focus().setFontFamily(event.target.value).run()
                : editor?.chain().focus().unsetFontFamily().run()
            }
            value={fontFamilyValue}
          >
            <option value="">Font</option>
            {FONT_FAMILIES.map((family) => (
              <option key={family} value={family}>
                {family}
              </option>
            ))}
          </select>
        </label>
        <label className="rich-text-select" title="Font size">
          <span className="visually-hidden">Font size</span>
          <select
            aria-label="Font size"
            onChange={(event) =>
              event.target.value
                ? editor?.chain().focus().setFontSize(event.target.value).run()
                : editor?.chain().focus().unsetFontSize().run()
            }
            value={fontSizeValue}
          >
            <option value="">Size</option>
            {FONT_SIZES.map((size) => (
              <option key={size} value={size}>
                {size.replace("px", "")}
              </option>
            ))}
            {fontSizeValue && !FONT_SIZES.includes(fontSizeValue) ? (
              <option value={fontSizeValue}>{fontSizeValue.replace("px", "")}</option>
            ) : null}
          </select>
        </label>
        <ColorControl
          icon={<Palette aria-hidden="true" size={16} />}
          label="Text color"
          onSelect={(value) => editor?.chain().focus().setColor(value).run()}
          presets={TEXT_COLORS}
          value={textColor}
        />
        <ToolButton
          active={active?.highlight}
          label="Highlight"
          onClick={() => editor?.chain().focus().toggleHighlight({ color: "#fef08a" }).run()}
        >
          <Highlighter aria-hidden="true" size={16} />
        </ToolButton>
        <ColorControl
          allowClear
          icon={<Highlighter aria-hidden="true" size={16} />}
          label="Highlight color"
          onClear={() => editor?.chain().focus().unsetHighlight().run()}
          onSelect={(value) => editor?.chain().focus().setHighlight({ color: value }).run()}
          presets={HIGHLIGHT_COLORS}
          value={highlightColor}
        />

        <ToolbarDivider />

        <ToolButton
          active={active?.h1}
          label="Heading 1"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.h2}
          label="Heading 2"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.h3}
          label="Heading 3"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 aria-hidden="true" size={16} />
        </ToolButton>

        <ToolbarDivider />

        <ToolButton
          active={active?.bullet}
          label="Bulleted list"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.ordered}
          label="Numbered list"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton label="Decrease indent" onClick={() => changeIndent(-2)}>
          <IndentDecrease aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton label="Increase indent" onClick={() => changeIndent(2)}>
          <IndentIncrease aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          label="Nest list item"
          onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}
        >
          <ListIndentIncrease aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          label="Unnest list item"
          onClick={() => editor?.chain().focus().liftListItem("listItem").run()}
        >
          <ListIndentDecrease aria-hidden="true" size={16} />
        </ToolButton>

        <ToolbarDivider />

        <ToolButton
          active={active?.left}
          label="Align left"
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
        >
          <AlignLeft aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.center}
          label="Align center"
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
        >
          <AlignCenter aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.right}
          label="Align right"
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
        >
          <AlignRight aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          active={active?.justify}
          label="Justify"
          onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
        >
          <AlignJustify aria-hidden="true" size={16} />
        </ToolButton>

        <ToolbarDivider />

        <ToolButton active={active?.link} label="Link" onClick={setLink}>
          <LinkIcon aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          label="Insert table"
          onClick={() =>
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
        >
          <TableIcon aria-hidden="true" size={16} />
        </ToolButton>
        {active?.table ? (
          <>
            <ToolButton label="Add row" onClick={() => editor?.chain().focus().addRowAfter().run()}>
              <Rows3 aria-hidden="true" size={16} />
            </ToolButton>
            <ToolButton
              label="Add column"
              onClick={() => editor?.chain().focus().addColumnAfter().run()}
            >
              <Columns3 aria-hidden="true" size={16} />
            </ToolButton>
            <ToolButton
              label="Delete row"
              onClick={() => editor?.chain().focus().deleteRow().run()}
            >
              <Trash2 aria-hidden="true" size={16} />
            </ToolButton>
            <ToolButton
              label="Delete table"
              onClick={() => editor?.chain().focus().deleteTable().run()}
            >
              <TableIcon aria-hidden="true" size={16} />
            </ToolButton>
          </>
        ) : null}

        <ToolbarDivider />

        <ToolButton
          label="Clear formatting"
          onClick={() =>
            editor?.chain().focus().unsetAllMarks().clearNodes().unsetTextAlign().run()
          }
        >
          <Eraser aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          disabled={!active?.canUndo}
          label="Undo"
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton
          disabled={!active?.canRedo}
          label="Redo"
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 aria-hidden="true" size={16} />
        </ToolButton>
        <ToolButton active={preview} label="Preview" onClick={() => setPreview((value) => !value)}>
          <Eye aria-hidden="true" size={16} />
        </ToolButton>
      </div>
      <div className={preview ? "rich-text-editor-preview" : "rich-text-editor-shell"}>
        {preview ? (
          <div
            className="rich-text-rendered"
            dangerouslySetInnerHTML={{ __html: sanitizeRichText(html) }}
          />
        ) : (
          <EditorContent editor={editor} />
        )}
      </div>
      {hint ? <small className="muted">{hint}</small> : null}
      <small className="muted">Formatting is sanitized on the server before saving.</small>
    </div>
  );
}
