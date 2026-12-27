// How the window looks beyond dark and light: the palette, the fonts, the
// text size, and a picture behind the main pane. Per-machine preferences in
// localStorage, like the colour scheme; the picture itself is in IndexedDB,
// which every window of the app shares.

import { useEffect, useSyncExternalStore } from "react";
import { ABACUS, paletteCss, paletteFor, PALETTES } from "./palettes.js";

export type TextSize = "small" | "default" | "large" | "larger";

export interface Appearance {
  palette: string;
  /** The interface font: the bundled one, or the system's. */
  font: "inter" | "system";
  codeFont: "jetbrains" | "system";
  size: TextSize;
  /** The picture's stamp, new for each picture; null without one. */
  wallpaper: string | null;
  /** How much of the palette covers the picture, in percent. */
  dim: number;
  /** In pixels. */
  blur: number;
}

export const DEFAULTS: Appearance = {
  palette: ABACUS.id,
  font: "inter",
  codeFont: "jetbrains",
  size: "default",
  wallpaper: null,
  dim: 80,
  blur: 0,
};

/** Below this the picture would be louder than the text on it. */
export const MIN_DIM = 55;
export const MAX_DIM = 97;
export const MAX_BLUR = 30;

const KEY = "abacus.appearance";
const SIZES: Record<TextSize, string> = {
  small: "13px",
  default: "14px",
  large: "15.5px",
  larger: "17px",
};
const SYSTEM_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SYSTEM_CODE_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** A stored choice as the window may rely on it; anything unknown is the default. */
export function readAppearance(raw: string | null): Appearance {
  let value: Partial<Record<keyof Appearance, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (typeof parsed === "object" && parsed !== null) value = parsed;
  } catch {
    // Not ours, or half written: the defaults.
  }
  const within = (number: unknown, low: number, high: number, fallback: number) =>
    typeof number === "number" && Number.isFinite(number)
      ? Math.min(high, Math.max(low, number))
      : fallback;
  return {
    palette: PALETTES.some((palette) => palette.id === value.palette)
      ? (value.palette as string)
      : DEFAULTS.palette,
    font: value.font === "system" ? "system" : "inter",
    codeFont: value.codeFont === "system" ? "system" : "jetbrains",
    size:
      typeof value.size === "string" && value.size in SIZES
        ? (value.size as TextSize)
        : DEFAULTS.size,
    wallpaper: typeof value.wallpaper === "string" ? value.wallpaper : null,
    dim: within(value.dim, MIN_DIM, MAX_DIM, DEFAULTS.dim),
    blur: within(value.blur, 0, MAX_BLUR, DEFAULTS.blur),
  };
}

function stored(): Appearance {
  try {
    return readAppearance(localStorage.getItem(KEY));
  } catch {
    return DEFAULTS;
  }
}

let current: Appearance | null = null;
const listeners = new Set<() => void>();
const snapshot = () => (current ??= stored());

function changed(next: Appearance): void {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  // Another window's change arrives as a storage event.
  const follow = (event: StorageEvent) => {
    if (event.key === KEY) changed(readAppearance(event.newValue));
  };
  if (listeners.size === 0) window.addEventListener("storage", follow);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", follow);
  };
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULTS);
}

export function changeAppearance(patch: Partial<Appearance>): void {
  const next = { ...snapshot(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private storage off: the choice still applies to this window.
  }
  changed(next);
}

/** Put the palette, the fonts and the text size on the document. Mount once, at the root. */
export function useAppliedAppearance(): void {
  const { palette, font, codeFont, size, wallpaper } = useAppearance();
  useEffect(() => {
    let sheet = document.getElementById("abacus-palette");
    if (!sheet) {
      sheet = document.createElement("style");
      sheet.id = "abacus-palette";
      document.head.append(sheet);
    }
    sheet.textContent = paletteCss(paletteFor(palette));
  }, [palette]);
  useEffect(() => {
    const { style, dataset } = document.documentElement;
    const put = (name: string, value: string | null) =>
      value ? style.setProperty(name, value) : style.removeProperty(name);
    put("--font-sans", font === "system" ? SYSTEM_FONT : null);
    put("--font-mono", codeFont === "system" ? SYSTEM_CODE_FONT : null);
    put("--ui-font-size", size === "default" ? null : SIZES[size]);
    if (wallpaper) dataset.wallpaper = "";
    else delete dataset.wallpaper;
  }, [font, codeFont, size, wallpaper]);
}
