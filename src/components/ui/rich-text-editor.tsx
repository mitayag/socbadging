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
import { useState, type ReactNode } from "react";

import {
  looksLikeHtml,
  plainTextToHtml,
  sanitizeRichText,
} from "@/modules/badge-library/rich-text";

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
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className={`rich-text-tool${active ? " active" : ""}`}
      onClick={onClick}
      onMouseDown={(event) => event.preventDefault()}
      title={label}
      type="button"
    >
      {children}
    </button>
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
    selector: ({ editor: current }) => ({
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
      left: current?.isActive({ textAlign: "left" }) ?? false,
      center: current?.isActive({ textAlign: "center" }) ?? false,
      right: current?.isActive({ textAlign: "right" }) ?? false,
    }),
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

  const color = (editor?.getAttributes("textStyle").color as string | undefined) ?? "#163a63";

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
          <strong>B</strong>
        </ToolButton>
        <ToolButton
          active={active?.italic}
          label="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <em>I</em>
        </ToolButton>
        <ToolButton
          active={active?.underline}
          label="Underline"
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <span style={{ textDecoration: "underline" }}>U</span>
        </ToolButton>
        <ToolButton
          active={active?.strike}
          label="Strikethrough"
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <span style={{ textDecoration: "line-through" }}>S</span>
        </ToolButton>
        <label className="rich-text-select" title="Font family">
          <span className="visually-hidden">Font family</span>
          <select
            aria-label="Font family"
            onChange={(event) =>
              event.target.value
                ? editor?.chain().focus().setFontFamily(event.target.value).run()
                : editor?.chain().focus().unsetFontFamily().run()
            }
          >
            <option value="">Font</option>
            <option value="Arial">Arial</option>
            <option value="Georgia">Georgia</option>
            <option value="Times New Roman">Times New Roman</option>
            <option value="Verdana">Verdana</option>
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
          >
            <option value="">Size</option>
            <option value="12px">12</option>
            <option value="14px">14</option>
            <option value="16px">16</option>
            <option value="18px">18</option>
            <option value="24px">24</option>
          </select>
        </label>
        <ToolButton
          active={active?.h1}
          label="Heading 1"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          H1
        </ToolButton>
        <ToolButton
          active={active?.h2}
          label="Heading 2"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          H2
        </ToolButton>
        <ToolButton
          active={active?.h3}
          label="Heading 3"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H3
        </ToolButton>
        <ToolButton
          active={active?.bullet}
          label="Bulleted list"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          • List
        </ToolButton>
        <ToolButton
          active={active?.ordered}
          label="Numbered list"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          1. List
        </ToolButton>
        <ToolButton label="Decrease indent" onClick={() => changeIndent(-2)}>
          Outdent
        </ToolButton>
        <ToolButton label="Increase indent" onClick={() => changeIndent(2)}>
          Indent
        </ToolButton>
        <ToolButton
          label="Nest list item"
          onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}
        >
          Nest
        </ToolButton>
        <ToolButton
          label="Unnest list item"
          onClick={() => editor?.chain().focus().liftListItem("listItem").run()}
        >
          Unnest
        </ToolButton>
        <ToolButton
          active={active?.left}
          label="Align left"
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
        >
          Left
        </ToolButton>
        <ToolButton
          active={active?.center}
          label="Align center"
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
        >
          Center
        </ToolButton>
        <ToolButton
          active={active?.right}
          label="Align right"
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
        >
          Right
        </ToolButton>
        <ToolButton active={active?.link} label="Link" onClick={setLink}>
          Link
        </ToolButton>
        <ToolButton
          active={active?.highlight}
          label="Highlight"
          onClick={() => editor?.chain().focus().toggleHighlight({ color: "#fef08a" }).run()}
        >
          Highlight
        </ToolButton>
        <label className="rich-text-color" title="Text color">
          <span aria-hidden="true">A</span>
          <input
            aria-label="Text color"
            onChange={(event) => editor?.chain().focus().setColor(event.target.value).run()}
            type="color"
            value={color}
          />
        </label>
        <ToolButton
          label="Insert table"
          onClick={() =>
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
        >
          Table
        </ToolButton>
        <ToolButton
          label="Clear formatting"
          onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
        >
          Clear
        </ToolButton>
        <ToolButton label="Undo" onClick={() => editor?.chain().focus().undo().run()}>
          Undo
        </ToolButton>
        <ToolButton label="Redo" onClick={() => editor?.chain().focus().redo().run()}>
          Redo
        </ToolButton>
        <ToolButton active={preview} label="Preview" onClick={() => setPreview((value) => !value)}>
          Preview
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
