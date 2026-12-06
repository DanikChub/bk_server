"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Code2,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Palette,
  RemoveFormatting,
  Table,
  Underline,
} from "lucide-react";
import {
  inlineRichTextColor,
  normalizeRichTextColor,
} from "../model/rich-text-color";
import "./rich-text-editor.css";

type Command =
  | "bold"
  | "italic"
  | "underline"
  | "insertUnorderedList"
  | "insertOrderedList"
  | "removeFormat"
  | "foreColor";

const allowedTags = new Set([
  "A",
  "B",
  "BLOCKQUOTE",
  "BR",
  "EM",
  "FONT",
  "H2",
  "H3",
  "I",
  "IMG",
  "LI",
  "OL",
  "P",
  "SPAN",
  "STRONG",
  "TABLE",
  "TBODY",
  "TD",
  "TH",
  "TR",
  "U",
  "UL",
]);

function sanitizeHtml(value: string) {
  const documentValue = new DOMParser().parseFromString(value, "text/html");
  const visit = (parent: ParentNode) => {
    for (const element of [...parent.children]) {
      visit(element);
      if (!allowedTags.has(element.tagName)) {
        element.replaceWith(...element.childNodes);
        continue;
      }
      for (const attribute of [...element.attributes]) {
        const name = attribute.name.toLowerCase();
        if (element.tagName === "SPAN" && name === "style") {
          const safeColor = inlineRichTextColor(attribute.value);
          if (safeColor) element.setAttribute("style", safeColor);
          else element.removeAttribute(attribute.name);
          continue;
        }
        const allowed =
          (element.tagName === "A" && ["href", "title"].includes(name)) ||
          (element.tagName === "IMG" &&
            ["src", "alt", "width", "height"].includes(name)) ||
          (element.tagName === "FONT" && name === "color") ||
          (["TD", "TH"].includes(element.tagName) &&
            ["colspan", "rowspan"].includes(name));
        if (!allowed) element.removeAttribute(attribute.name);
      }
      if (element.tagName === "FONT") {
        const color = element.getAttribute("color");
        if (color) {
          const safeColor = normalizeRichTextColor(color);
          if (safeColor) element.setAttribute("color", safeColor);
          else element.removeAttribute("color");
        }
      }
      if (element.tagName === "A") {
        const href = element.getAttribute("href") ?? "";
        if (!/^(https?:|mailto:|tel:)/i.test(href))
          element.removeAttribute("href");
        element.setAttribute("rel", "noreferrer noopener");
      }
      if (element.tagName === "IMG") {
        const src = element.getAttribute("src") ?? "";
        if (!/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(src))
          element.remove();
      }
    }
  };
  visit(documentValue.body);
  return documentValue.body.innerHTML;
}

export function RichTextEditor({
  initialValue,
  onChange,
  ariaLabel = "Текст шаблона ответа",
  placeholder,
  toolbarVariant = "default",
}: {
  initialValue: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  toolbarVariant?: "default" | "summernote";
}) {
  const editor = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [html, setHtml] = useState(initialValue);
  const [sourceMode, setSourceMode] = useState(false);

  useEffect(() => {
    if (!sourceMode && editor.current) {
      const clean = sanitizeHtml(html);
      if (clean !== html) {
        // Sanitize server-provided HTML after hydration without touching DOMParser during SSR.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setHtml(clean);
        onChange(clean);
      }
      if (editor.current.innerHTML !== clean) editor.current.innerHTML = clean;
    }
  }, [html, sourceMode, onChange]);

  function update(value: string) {
    const clean = sanitizeHtml(value);
    setHtml(clean);
    onChange(clean);
  }

  function execute(command: Command, value?: string) {
    if (!editor.current || sourceMode) return;
    editor.current.focus();
    document.execCommand(command, false, value);
    update(editor.current.innerHTML);
  }

  function insertTable() {
    if (!editor.current || sourceMode) return;
    editor.current.focus();
    document.execCommand(
      "insertHTML",
      false,
      '<table border="1"><tbody><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p></p>',
    );
    update(editor.current.innerHTML);
  }

  function insertImage(file?: File) {
    if (!file || !editor.current || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string" || !editor.current) return;
      editor.current.focus();
      document.execCommand("insertImage", false, reader.result);
      update(editor.current.innerHTML);
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="rich-text-editor">
      <div
        className="rich-text-toolbar"
        data-variant={toolbarVariant}
        role="toolbar"
        aria-label={
          toolbarVariant === "summernote"
            ? "Форматирование ответа"
            : "Форматирование текста"
        }
      >
        <button
          className="rich-text-command-bold"
          type="button"
          title="Жирный"
          aria-label="Жирный"
          onClick={() => execute("bold")}
        >
          <Bold size={16} />
        </button>
        <button
          className="rich-text-command-underline"
          type="button"
          title="Подчёркнутый"
          aria-label="Подчёркнутый"
          onClick={() => execute("underline")}
        >
          <Underline size={16} />
        </button>
        <button
          className="rich-text-command-italic"
          type="button"
          title="Курсив"
          aria-label="Курсив"
          onClick={() => execute("italic")}
        >
          <Italic size={16} />
        </button>
        <button
          className="rich-text-command-unordered-list"
          type="button"
          title="Маркированный список"
          aria-label="Маркированный список"
          onClick={() => execute("insertUnorderedList")}
        >
          <List size={16} />
        </button>
        <button
          className="rich-text-command-ordered-list"
          type="button"
          title="Нумерованный список"
          aria-label="Нумерованный список"
          onClick={() => execute("insertOrderedList")}
        >
          <ListOrdered size={16} />
        </button>
        <label
          className="rich-text-color rich-text-command-color"
          title="Цвет текста"
          aria-label="Цвет текста"
        >
          <Palette size={16} />
          <input
            type="color"
            onChange={(event) => execute("foreColor", event.target.value)}
          />
        </label>
        <select
          className="rich-text-command-style"
          aria-label="Стиль абзаца"
          defaultValue="p"
          onChange={(event) => {
            editor.current?.focus();
            document.execCommand(
              "formatBlock",
              false,
              `<${event.target.value}>`,
            );
            if (editor.current) update(editor.current.innerHTML);
          }}
        >
          <option value="p">Обычный текст</option>
          <option value="h2">Заголовок</option>
          <option value="h3">Подзаголовок</option>
          <option value="blockquote">Цитата</option>
        </select>
        <button
          className="rich-text-command-table"
          type="button"
          title="Таблица 2 × 2"
          aria-label="Вставить таблицу"
          onClick={insertTable}
        >
          <Table size={16} />
        </button>
        <button
          className="rich-text-command-clear"
          type="button"
          title="Сбросить форматирование"
          aria-label="Сбросить форматирование"
          onClick={() => execute("removeFormat")}
        >
          <RemoveFormatting size={16} />
        </button>
        <button
          className="rich-text-command-source"
          type="button"
          title={sourceMode ? "Визуальный режим" : "Исходный код"}
          aria-label={sourceMode ? "Визуальный режим" : "Исходный код"}
          aria-pressed={sourceMode}
          onClick={() => setSourceMode((value) => !value)}
        >
          <Code2 size={16} />
        </button>
        <button
          className="rich-text-command-image"
          type="button"
          title="Вставить изображение"
          aria-label="Вставить изображение"
          onClick={() => imageInput.current?.click()}
        >
          <ImagePlus size={16} />
        </button>
        <input
          ref={imageInput}
          className="rich-text-image-input"
          type="file"
          accept="image/*"
          onChange={(event) => {
            insertImage(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {sourceMode ? (
        <textarea
          className="rich-text-source"
          aria-label={`HTML: ${ariaLabel}`}
          value={html}
          onChange={(event) => update(event.target.value)}
          spellCheck={false}
        />
      ) : (
        <div
          ref={editor}
          className="rich-text-content"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label={ariaLabel}
          aria-multiline="true"
          data-placeholder={placeholder}
          onInput={(event) => update(event.currentTarget.innerHTML)}
        />
      )}
    </div>
  );
}
