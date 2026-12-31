// Creating a workspace window with the frameless, Codex-style chrome.
//
// macOS keeps its traffic lights inset into our own title bar; Windows and
// Linux get a hidden title bar with native caption buttons drawn over it, so
// the app's top bar reaches the window edge on every platform.

import { BrowserWindow, dialog, shell } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { editWithRightClick } from "./editMenu.js";

/** Matches the UI's `--app-chrome-height`, so caption buttons line up with the top bar. */
export const TITLE_BAR_HEIGHT = 44;

/**
 * How long a window waits for its page to draw before it shows anyway. A page
 * that never draws (a failing GPU driver, a renderer an antivirus stopped)
 * would otherwise leave the window, and the app with it, invisible: every
 * later launch only hands over to that hidden instance.
 */
export const SHOW_ANYWAY_MS = 5_000;

/** What a window is drawn in before its page has said. */
export interface WindowColors {
  background: string;
  symbols: string;
}

const DEFAULT_COLORS: WindowColors = { background: "#0e0b14", symbols: "#bcb5c9" };

const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** Colours a page or a file gave, as the window may use them; null when they are not colours. */
export function windowColors(value: unknown): WindowColors | null {
  const { background, symbols } = (value ?? {}) as Record<string, unknown>;
  return isColor(background) && isColor(symbols) ? { background, symbols } : null;
}

/** The last colours a window took, so the next one opens in them rather than flashing dark. */
export function readWindowColors(file: string): WindowColors {
  try {
    return windowColors(JSON.parse(readFileSync(file, "utf8"))) ?? DEFAULT_COLORS;
  } catch {
    return DEFAULT_COLORS;
  }
}

/** Draw `window`'s caption buttons and backdrop in its page's colours, and keep them in `file`. */
export function paintWindow(window: BrowserWindow, value: unknown, file: string): void {
  const colors = windowColors(value);
  if (!colors || window.isDestroyed()) return;
  window.setBackgroundColor(colors.background);
  if (process.platform !== "darwin") {
    const clear = (value as { clear?: unknown }).clear === true;
    try {
      window.setTitleBarOverlay({
        color: clear ? "#00000000" : colors.background,
        symbolColor: colors.symbols,
        height: TITLE_BAR_HEIGHT,
      });
    } catch {
      // A window without caption buttons of ours has none to colour.
    }
  }
  const kept = readWindowColors(file);
  if (kept.background === colors.background && kept.symbols === colors.symbols) return;
  try {
    writeFileSync(file, JSON.stringify(colors));
  } catch {
    // The next window opens in the older colours, and is repainted.
  }
}

export function createWindow(options: {
  preload: string;
  devServerUrl?: string;
  rendererHtml: string;
  colors?: WindowColors;
}): BrowserWindow {
  const colors = options.colors ?? DEFAULT_COLORS;
  const mac = process.platform === "darwin";
  const window = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 880,
    minHeight: 560,
    show: false,
    backgroundColor: colors.background,
    title: "Abacus",
    titleBarStyle: mac ? "hiddenInset" : "hidden",
    trafficLightPosition: mac ? { x: 16, y: 15 } : undefined,
    titleBarOverlay: mac
      ? undefined
      : { color: colors.background, symbolColor: colors.symbols, height: TITLE_BAR_HEIGHT },
    webPreferences: {
      preload: options.preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  showWhenDrawn(window);
  reportPageFailures(window);
  editWithRightClick(window.webContents);

  // Links in a transcript open in the person's browser; the app window never
  // navigates away from itself, and never opens child windows.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url !== window.webContents.getURL()) {
      event.preventDefault();
      if (isExternalUrl(url)) void shell.openExternal(url);
    }
  });

  if (options.devServerUrl) void window.loadURL(options.devServerUrl);
  else void window.loadFile(options.rendererHtml);
  return window;
}

type Showable = Pick<BrowserWindow, "once" | "isDestroyed" | "isVisible" | "show">;

/** Show `window` once its page has drawn, so it never flashes white, or after `ms` regardless. */
export function showWhenDrawn(window: Showable, ms = SHOW_ANYWAY_MS): void {
  const show = () => {
    clearTimeout(timer);
    if (!window.isDestroyed() && !window.isVisible()) window.show();
  };
  const timer = setTimeout(show, ms);
  window.once("ready-to-show", show);
}

/** What to tell the person when the page's process ended; null when it ended normally. */
export function pageGone(details: { reason: string; exitCode: number }): string | null {
  if (details.reason === "clean-exit") return null;
  return `Its page stopped (${details.reason}, exit code ${details.exitCode}).`;
}

/** What to tell the person when the page did not load; null for a frame in it, or a load another replaced. */
export function pageNotLoaded(
  code: number,
  description: string,
  mainFrame: boolean,
): string | null {
  // -3 is ERR_ABORTED: a navigation that gave way to another, not a failure.
  if (!mainFrame || code === -3) return null;
  return `Its page did not load (${description || "error"} ${code}).`;
}

/** A page that crashed or did not load says so, in a window that shows, rather than staying blank. */
function reportPageFailures(window: BrowserWindow): void {
  let asking = false;
  const failed = async (what: string | null) => {
    if (!what || asking || window.isDestroyed()) return;
    asking = true;
    if (!window.isVisible()) window.show();
    const { response } = await dialog.showMessageBox(window, {
      type: "error",
      message: "Abacus could not show this window",
      detail: `${what} Reload to try again.`,
      buttons: ["Reload", "Close window"],
      defaultId: 0,
      cancelId: 1,
    });
    asking = false;
    if (window.isDestroyed()) return;
    if (response === 0) window.webContents.reload();
    else window.close();
  };
  window.webContents.on("render-process-gone", (_event, details) => void failed(pageGone(details)));
  window.webContents.on("did-fail-load", (_event, code, description, _url, mainFrame) => {
    void failed(pageNotLoaded(code, description, mainFrame));
  });
}

/** Only web links leave the app; file:, javascript: and custom schemes do not. */
export function isExternalUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" || protocol === "mailto:";
  } catch {
    return false;
  }
}

export function rendererPaths(outDir: string): {
  preload: string;
  rendererHtml: string;
  petHtml: string;
} {
  return {
    preload: join(outDir, "preload", "index.cjs"),
    rendererHtml: join(outDir, "renderer", "index.html"),
    petHtml: join(outDir, "renderer", "pet.html"),
  };
}
