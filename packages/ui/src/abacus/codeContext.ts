// Queued code selections & line annotations attached from the Code editor to
// the next outgoing chat message.

import { create } from "zustand";

export interface CodeContextItem {
  id: string;
  path: string;
  startLine: number;
  endLine: number;
  code: string;
  comment?: string;
}

export interface CodeFocusTarget {
  path: string;
  line: number;
  seq: number;
}

export interface CodeContextState {
  items: CodeContextItem[];
  focusTarget: CodeFocusTarget | null;
  addCodeContext: (item: Omit<CodeContextItem, "id">) => CodeContextItem;
  updateCodeContextComment: (id: string, comment: string) => void;
  removeCodeContext: (id: string) => void;
  clearCodeContext: () => void;
  focusCodeLocation: (path: string, line: number) => void;
  clearFocusTarget: () => void;
}

let nextId = 0;

export const useCodeContext = create<CodeContextState>((set) => ({
  items: [],
  focusTarget: null,

  addCodeContext: (item) => {
    const created: CodeContextItem = {
      ...item,
      id: `ctx-${++nextId}`,
      comment: item.comment?.trim() || undefined,
    };
    set((state) => ({ items: [...state.items, created] }));
    return created;
  },

  updateCodeContextComment: (id, comment) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, comment: comment.trim() || undefined } : item,
      ),
    })),

  removeCodeContext: (id) =>
    set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

  clearCodeContext: () => set({ items: [] }),

  focusCodeLocation: (path, line) =>
    set((state) => ({
      focusTarget: { path, line: Math.max(1, line), seq: (state.focusTarget?.seq ?? 0) + 1 },
    })),

  clearFocusTarget: () => set({ focusTarget: null }),
}));

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\r?\n/g, " ");
}

/** Format a line range label such as `L10-L24` or `L10`. */
export function formatLineRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}-L${endLine}`;
}

/** Prepend queued code context items cleanly to the outgoing chat message. */
export function formatCodeContextPrompt(
  items: readonly CodeContextItem[],
  message: string,
): string {
  if (items.length === 0) return message;
  const blocks = items.map((item) => {
    const lines =
      item.startLine === item.endLine ? `${item.startLine}` : `${item.startLine}-${item.endLine}`;
    const commentAttr = item.comment?.trim() ? ` comment="${escapeAttr(item.comment.trim())}"` : "";
    return `<code_context file="${escapeAttr(item.path)}" lines="${lines}"${commentAttr}>\n${item.code}\n</code_context>`;
  });
  const body = message.trim();
  return body ? `${blocks.join("\n\n")}\n\n${body}` : blocks.join("\n\n");
}
