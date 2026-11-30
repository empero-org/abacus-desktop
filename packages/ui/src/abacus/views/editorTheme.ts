// CodeMirror 6 theme and language detection matching Abacus's Empero palette.

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import {
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import type { Extension } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from "@codemirror/view";

export interface DetectedLanguage {
  id: string;
  label: string;
  extension: Extension | null;
}

/** Detect CodeMirror language support and identifier from a file path. */
export function detectLanguage(path: string): DetectedLanguage {
  const lower = path.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot >= 0 ? lower.slice(dot) : "";
  switch (ext) {
    case ".ts":
    case ".mts":
    case ".cts":
      return { id: "typescript", label: "TypeScript", extension: javascript({ typescript: true }) };
    case ".tsx":
      return {
        id: "tsx",
        label: "TSX",
        extension: javascript({ typescript: true, jsx: true }),
      };
    case ".js":
    case ".mjs":
    case ".cjs":
      return { id: "javascript", label: "JavaScript", extension: javascript() };
    case ".jsx":
      return { id: "jsx", label: "JSX", extension: javascript({ jsx: true }) };
    case ".rs":
      return { id: "rust", label: "Rust", extension: rust() };
    case ".py":
    case ".pyi":
      return { id: "python", label: "Python", extension: python() };
    case ".json":
    case ".jsonc":
      return { id: "json", label: "JSON", extension: json() };
    case ".css":
    case ".scss":
      return { id: "css", label: "CSS", extension: css() };
    case ".html":
    case ".htm":
    case ".xml":
    case ".svg":
      return { id: "html", label: "HTML", extension: html() };
    case ".md":
    case ".mdx":
    case ".markdown":
      return { id: "markdown", label: "Markdown", extension: markdown() };
    default:
      return { id: "plaintext", label: "Plain Text", extension: null };
  }
}

/** Remap CodeMirror's default light palette onto Empero's midnight dark palette. */
const DARK_COLOR_MAP: Record<string, string> = {
  "#404740": "#8f88a0",
  "#708": "#c792ea",
  "#219": "#f78c6c",
  "#164": "#f78c6c",
  "#a11": "#c3e88d",
  "#e40": "#89ddff",
  "#00f": "#82aaff",
  "#00c": "#82aaff",
  "#30a": "#b66bff",
  "#085": "#ffcb6b",
  "#167": "#89ddff",
  "#256": "#c792ea",
  "#940": "#7c7491",
  "#f00": "#ff8f9b",
};

const darkHighlightStyle = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) => {
    const color = typeof spec.color === "string" ? DARK_COLOR_MAP[spec.color] : undefined;
    return color ? { ...spec, color } : spec;
  }),
);

export function abacusEditorTheme(dark: boolean): Extension {
  const chrome = EditorView.theme(
    {
      "&": {
        height: "100%",
        backgroundColor: "var(--color-panel)",
        color: "var(--color-foreground)",
        fontFamily: "var(--font-mono)",
        fontSize: "13px",
      },
      ".cm-scroller": {
        fontFamily: "var(--font-mono)",
        lineHeight: "1.6",
        overflow: "auto",
      },
      ".cm-content": {
        caretColor: "var(--color-brand)",
        padding: "8px 0",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--color-brand)",
        borderLeftWidth: "2px",
      },
      ".cm-gutters": {
        backgroundColor: "var(--color-panel)",
        color: "var(--color-foreground-subtlest)",
        borderRight: "1px solid var(--color-border)",
        paddingRight: "4px",
        userSelect: "none",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "var(--color-surface)",
        color: "var(--color-foreground-subtle)",
      },
      ".cm-activeLine": {
        backgroundColor: "var(--color-surface)",
      },
      "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
        {
          backgroundColor: "color-mix(in oklab, var(--color-brand) 28%, transparent)",
        },
      ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor: "color-mix(in oklab, var(--color-brand) 22%, transparent)",
        outline: "1px solid color-mix(in oklab, var(--color-brand) 45%, transparent)",
      },
      ".cm-selectionMatch": {
        backgroundColor: "color-mix(in oklab, var(--color-brand) 16%, transparent)",
      },
      ".cm-panels": {
        backgroundColor: "var(--color-sidebar)",
        color: "var(--color-foreground)",
        borderBottom: "1px solid var(--color-border)",
      },
      ".cm-search": {
        fontFamily: "var(--font-sans)",
        fontSize: "12px",
        padding: "6px 10px",
      },
      ".cm-search input, .cm-search button": {
        backgroundColor: "var(--color-input)",
        color: "var(--color-foreground)",
        border: "1px solid var(--color-input-border)",
        borderRadius: "4px",
        padding: "2px 6px",
      },
      ".cm-search button:hover": {
        backgroundColor: "var(--color-hover)",
      },
      ".cm-foldPlaceholder": {
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        color: "var(--color-foreground-subtlest)",
        borderRadius: "3px",
        padding: "0 4px",
      },
    },
    { dark },
  );

  return [chrome, syntaxHighlighting(dark ? darkHighlightStyle : defaultHighlightStyle)];
}

/** Base CodeMirror 6 editing extensions shared across all open files. */
export function baseEditorExtensions(dark: boolean): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    foldGutter(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, ...foldKeymap, indentWithTab]),
    abacusEditorTheme(dark),
  ];
}
