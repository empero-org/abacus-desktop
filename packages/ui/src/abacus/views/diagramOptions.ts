// Diagrams in the palette's colours. Mermaid's own theme draws dark lines and
// pale boxes whatever is behind them: on a dark window the arrows were gone.

import type { MermaidOptions } from "streamdown";
import { paletteFor } from "../palettes.js";

const made = new Map<string, MermaidOptions>();

/** The same object for the same colours, as a new one draws every diagram again. */
export function diagramOptions(id: string, dark: boolean): MermaidOptions {
  const key = `${id} ${dark}`;
  let options = made.get(key);
  if (!options) {
    const colors = paletteFor(id)[dark ? "dark" : "light"];
    const box = dark ? colors.raised : colors.sidebar;
    options = {
      config: {
        theme: "base",
        themeVariables: {
          darkMode: dark,
          background: colors.background,
          primaryColor: box,
          primaryTextColor: colors.ink,
          primaryBorderColor: colors.accent,
          secondaryColor: colors.card,
          tertiaryColor: colors.sidebar,
          lineColor: colors.subtlest,
          textColor: colors.ink,
          edgeLabelBackground: colors.background,
          noteBkgColor: box,
          noteTextColor: colors.ink,
          noteBorderColor: colors.subtlest,
        },
      },
    };
    made.set(key, options);
  }
  return options;
}
