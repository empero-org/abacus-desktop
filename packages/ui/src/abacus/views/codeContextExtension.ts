// CodeMirror 6 line-highlight decorations for lines marked as chat context or annotated.

import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";

export interface ContextHighlightRange {
  id: string;
  startLine: number;
  endLine: number;
  hasComment: boolean;
}

export const setContextRangesEffect = StateEffect.define<ContextHighlightRange[]>();

export const codeContextRangesField = StateField.define<ContextHighlightRange[]>({
  create: () => [],
  update(ranges, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setContextRangesEffect)) return effect.value;
    }
    return ranges;
  },
});

const contextDecorations = EditorView.decorations.compute([codeContextRangesField], (state) => {
  const ranges = state.field(codeContextRangesField);
  if (ranges.length === 0) return Decoration.none;

  const lineFlags = new Map<number, boolean>();
  for (const range of ranges) {
    const start = Math.max(1, Math.min(range.startLine, state.doc.lines));
    const end = Math.max(start, Math.min(range.endLine, state.doc.lines));
    for (let ln = start; ln <= end; ln += 1) {
      lineFlags.set(ln, Boolean(lineFlags.get(ln)) || range.hasComment);
    }
  }

  const decos = [...lineFlags.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ln, hasComment]) => {
      const from = state.doc.line(ln).from;
      return Decoration.line({
        class: hasComment ? "cm-context-line cm-context-annotated" : "cm-context-line",
      }).range(from);
    });

  return Decoration.set(decos, true);
});

const contextHighlightTheme = EditorView.baseTheme({
  ".cm-context-line": {
    backgroundColor: "color-mix(in oklab, var(--color-brand) 10%, transparent)",
    boxShadow: "inset 2px 0 0 var(--color-brand)",
  },
  ".cm-context-annotated": {
    backgroundColor: "color-mix(in oklab, var(--color-warning) 12%, transparent)",
    boxShadow: "inset 2px 0 0 var(--color-warning)",
  },
});

export function codeContextHighlightExtension(): Extension {
  return [codeContextRangesField, contextDecorations, contextHighlightTheme];
}
