// What Streamdown renders with. Formulas and diagrams are most of a megabyte
// that few answers need, so each loads the first time a text has one; the
// source shows until then.

import { useSyncExternalStore } from "react";
import { code } from "@streamdown/code";
import type { PluginConfig } from "streamdown";

type Extra = "math" | "mermaid";

const load: Record<Extra, () => Promise<PluginConfig>> = {
  // Math only between `$$`: a coding agent writes "$0 and $8/month" and "$HOME
  // or $PATH" far more often than `$x$`, and single dollars turned those into
  // formulas.
  math: async () => ({
    math: (await import("@streamdown/math")).createMathPlugin({ singleDollarTextMath: false }),
  }),
  mermaid: async () => ({ mermaid: (await import("@streamdown/mermaid")).mermaid }),
};

let plugins: PluginConfig = { code };
const asked = new Set<Extra>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What `text` needs besides highlighted code. */
export function extras(text: string): Extra[] {
  const needs: Extra[] = [];
  if (text.includes("$$")) needs.push("math");
  if (/^[ \t>*+-]*(?:`{3,}|~{3,})[ \t]*mermaid\b/m.test(text)) needs.push("mermaid");
  return needs;
}

function want(extra: Extra): void {
  if (asked.has(extra)) return;
  asked.add(extra);
  load[extra]().then(
    (loaded) => {
      plugins = { ...plugins, ...loaded };
      for (const listener of listeners) listener();
    },
    // Asked again with the next text that has one.
    () => asked.delete(extra),
  );
}

export function useMarkdownPlugins(text: string): PluginConfig {
  for (const extra of extras(text)) want(extra);
  return useSyncExternalStore(subscribe, () => plugins);
}
