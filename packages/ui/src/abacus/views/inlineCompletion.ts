// Cursor-style inline ghost-text autocomplete for CodeMirror 6.
// Debounces edits, queries `code/complete` on the app server, renders single-line
// and multi-line ghost text, and supports Tab / Mod+Right / Escape.

import {
  Prec,
  StateEffect,
  StateField,
  Transaction,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";

export const MAX_PREFIX_CHARS = 4000;
export const MAX_SUFFIX_CHARS = 1500;
const DEFAULT_DEBOUNCE_MS = 350;

export interface GhostSuggestion {
  text: string;
  pos: number;
}

export interface CodeCompleteRequest {
  path: string;
  language: string;
  prefix: string;
  suffix: string;
}

export interface InlineCompletionOptions {
  enabled: () => boolean;
  getFileMeta: () => { path: string; language: string };
  requestCompletion: (req: CodeCompleteRequest) => Promise<string>;
  onLoadingChange?: (loading: boolean) => void;
  debounceMs?: number;
}

export const setGhostEffect = StateEffect.define<GhostSuggestion | null>();
export const clearGhostEffect = StateEffect.define<void>();

/** Extract bounded prefix/suffix context around `pos` for `code/complete`. */
export function extractCompletionContext(
  doc: string,
  pos: number,
): { prefix: string; suffix: string } {
  const clamped = Math.max(0, Math.min(pos, doc.length));
  const prefixStart = Math.max(0, clamped - MAX_PREFIX_CHARS);
  const suffixEnd = Math.min(doc.length, clamped + MAX_SUFFIX_CHARS);
  return {
    prefix: doc.slice(prefixStart, clamped),
    suffix: doc.slice(clamped, suffixEnd),
  };
}

/** Return the next word-like segment from the start of a ghost suggestion. */
export function nextWordSegment(text: string): string {
  if (!text) return "";
  const match = /^(?:\r?\n[ \t]*|[ \t]*[A-Za-z0-9_$]+|[ \t]*[^\sA-Za-z0-9_$]+)/.exec(text);
  return match ? match[0] : text.slice(0, 1);
}

class InlineGhostWidget extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }

  eq(other: InlineGhostWidget): boolean {
    return this.text === other.text;
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-ghost-text";
    span.textContent = this.text;
    span.setAttribute("aria-hidden", "true");
    return span;
  }
}

class BlockGhostWidget extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }

  eq(other: BlockGhostWidget): boolean {
    return this.text === other.text;
  }

  toDOM(): HTMLElement {
    const div = document.createElement("div");
    div.className = "cm-ghost-text-block";
    div.textContent = this.text;
    div.setAttribute("aria-hidden", "true");
    return div;
  }
}

function buildGhostDecorations(state: EditorState): DecorationSet {
  const suggestion = state.field(inlineCompletionField);
  if (!suggestion || !suggestion.text) return Decoration.none;
  if (suggestion.pos < 0 || suggestion.pos > state.doc.length) return Decoration.none;

  const newlineIdx = suggestion.text.indexOf("\n");
  const firstLine = newlineIdx === -1 ? suggestion.text : suggestion.text.slice(0, newlineIdx);
  const restLines = newlineIdx === -1 ? "" : suggestion.text.slice(newlineIdx + 1);

  const widgets = [];
  if (firstLine.length > 0) {
    widgets.push(
      Decoration.widget({
        widget: new InlineGhostWidget(firstLine),
        side: 1,
      }).range(suggestion.pos),
    );
  }
  if (newlineIdx !== -1) {
    const lineEnd = state.doc.lineAt(suggestion.pos).to;
    widgets.push(
      Decoration.widget({
        widget: new BlockGhostWidget(restLines),
        side: 1,
        block: true,
      }).range(lineEnd),
    );
  }
  return Decoration.set(widgets, true);
}

/** Check if `tr` is a pure insertion at `value.pos` matching the start of `value.text`. */
function trimMatchingPrefix(value: GhostSuggestion, tr: Transaction): GhostSuggestion | null {
  let changeCount = 0;
  let inserted = "";
  let valid = true;
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
    changeCount += 1;
    if (changeCount > 1 || fromA !== value.pos || toA !== value.pos) {
      valid = false;
      return;
    }
    inserted = text.toString();
  });
  if (!valid || changeCount !== 1 || inserted.length === 0) return null;
  if (!value.text.startsWith(inserted)) return null;
  const remaining = value.text.slice(inserted.length);
  if (!remaining) return null;
  const nextPos = value.pos + inserted.length;
  const sel = tr.state.selection.main;
  if (!sel.empty || sel.head !== nextPos) return null;
  return { text: remaining, pos: nextPos };
}

export const inlineCompletionField = StateField.define<GhostSuggestion | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(clearGhostEffect)) return null;
      if (effect.is(setGhostEffect)) {
        const next = effect.value;
        return next && next.text.length > 0 ? next : null;
      }
    }
    if (tr.docChanged) {
      return value ? trimMatchingPrefix(value, tr) : null;
    }
    if (tr.selection && value) {
      const sel = tr.state.selection.main;
      if (!sel.empty || sel.head !== value.pos) return null;
    }
    return value;
  },
});

const ghostDecorations = EditorView.decorations.compute([inlineCompletionField], (state) =>
  buildGhostDecorations(state),
);

export function acceptFullGhost(view: EditorView): boolean {
  const suggestion = view.state.field(inlineCompletionField, false);
  if (!suggestion || !suggestion.text) return false;
  const end = suggestion.pos + suggestion.text.length;
  view.dispatch({
    changes: { from: suggestion.pos, to: suggestion.pos, insert: suggestion.text },
    selection: { anchor: end },
    effects: clearGhostEffect.of(undefined),
  });
  return true;
}

export function acceptNextWordGhost(view: EditorView): boolean {
  const suggestion = view.state.field(inlineCompletionField, false);
  if (!suggestion || !suggestion.text) return false;
  const chunk = nextWordSegment(suggestion.text);
  if (!chunk) return false;
  const remaining = suggestion.text.slice(chunk.length);
  const nextPos = suggestion.pos + chunk.length;
  view.dispatch({
    changes: { from: suggestion.pos, to: suggestion.pos, insert: chunk },
    selection: { anchor: nextPos },
    effects: remaining
      ? setGhostEffect.of({ text: remaining, pos: nextPos })
      : clearGhostEffect.of(undefined),
  });
  return true;
}

export function dismissGhost(view: EditorView): boolean {
  const suggestion = view.state.field(inlineCompletionField, false);
  if (!suggestion) return false;
  view.dispatch({ effects: clearGhostEffect.of(undefined) });
  return true;
}

const ghostKeymap = Prec.highest(
  keymap.of([
    { key: "Tab", run: acceptFullGhost },
    { key: "Mod-ArrowRight", run: acceptNextWordGhost },
    { key: "Escape", run: dismissGhost },
  ]),
);

const ghostTheme = EditorView.baseTheme({
  ".cm-ghost-text": {
    opacity: "0.45",
    fontStyle: "italic",
    pointerEvents: "none",
    userSelect: "none",
  },
  ".cm-ghost-text-block": {
    opacity: "0.45",
    fontStyle: "italic",
    whiteSpace: "pre",
    pointerEvents: "none",
    userSelect: "none",
    lineHeight: "inherit",
    paddingLeft: "6px",
  },
});

export function inlineCompletionExtension(options: InlineCompletionOptions): Extension {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;

  const plugin = ViewPlugin.fromClass(
    class {
      private timer: ReturnType<typeof setTimeout> | null = null;
      private requestId = 0;
      private destroyed = false;

      update(vu: ViewUpdate) {
        if (!vu.docChanged) return;
        // Skip remote/programmatic document swaps or ghost-accept transactions.
        const skip = vu.transactions.some(
          (tr) =>
            tr.annotation(Transaction.remote) ||
            tr.effects.some((e) => e.is(setGhostEffect) || e.is(clearGhostEffect)),
        );
        if (skip) return;

        // If the user typed characters that matched the active ghost prefix, keep it smoothly.
        if (vu.state.field(inlineCompletionField, false)) return;

        this.cancel();
        if (!options.enabled()) return;

        const sel = vu.state.selection.main;
        if (!sel.empty) return;

        const id = ++this.requestId;
        this.timer = setTimeout(() => {
          this.timer = null;
          void this.fetch(vu.view, id);
        }, debounceMs);
      }

      private async fetch(view: EditorView, id: number) {
        if (this.destroyed || id !== this.requestId || !options.enabled()) return;
        const sel = view.state.selection.main;
        if (!sel.empty) return;

        const pos = sel.head;
        const docText = view.state.doc.toString();
        const { prefix, suffix } = extractCompletionContext(docText, pos);
        if (prefix.trim().length === 0) return;

        const { path, language } = options.getFileMeta();
        options.onLoadingChange?.(true);
        try {
          const completion = await options.requestCompletion({
            path,
            language,
            prefix,
            suffix,
          });
          if (this.destroyed || id !== this.requestId || !options.enabled()) return;
          if (!completion || completion.length === 0) return;
          const currentSel = view.state.selection.main;
          if (
            !currentSel.empty ||
            currentSel.head !== pos ||
            view.state.doc.length !== docText.length
          ) {
            return;
          }
          view.dispatch({ effects: setGhostEffect.of({ text: completion, pos }) });
        } catch {
          // Ignore transient RPC errors; autocomplete is best-effort.
        } finally {
          if (!this.destroyed && id === this.requestId) {
            options.onLoadingChange?.(false);
          }
        }
      }

      private cancel() {
        if (this.timer !== null) {
          clearTimeout(this.timer);
          this.timer = null;
        }
        this.requestId += 1;
        options.onLoadingChange?.(false);
      }

      destroy() {
        this.destroyed = true;
        this.cancel();
      }
    },
  );

  return [inlineCompletionField, ghostDecorations, ghostKeymap, ghostTheme, plugin];
}
