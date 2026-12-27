// What a window asks of its browser: tabs, where the page goes in the
// window, and moving it into a window of its own and back.

import { ipcMain, type IpcMainEvent } from "electron";
import type { Browser } from "./browser.js";
import type { BrowserWindows } from "./browserWindows.js";

/** Ports dev servers usually listen on; the first that answers is the app to preview. */
const DEV_PORTS = [5173, 3000, 3001, 8080, 8000, 4321, 4200, 5000, 8888, 4173, 5174];

async function detectDevServer(): Promise<string | null> {
  const answers = await Promise.all(
    DEV_PORTS.map((port) =>
      fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(600) })
        .then(() => `http://localhost:${port}/`)
        .catch(() => null),
    ),
  );
  return answers.find(Boolean) ?? null;
}

export function answerBrowserRequests(browsers: BrowserWindows): void {
  ipcMain.handle("browser:state", (event) => browsers.for(event.sender).state());
  ipcMain.handle("browser:open", (event, url: unknown) =>
    browsers.for(event.sender).open(typeof url === "string" ? url : undefined),
  );
  ipcMain.handle("browser:detect", () => detectDevServer());
  ipcMain.handle("browser:popout", (event) => browsers.popOut(event.sender));
  ipcMain.handle("browser:dock", (event) => browsers.dock(event.sender));
  const tabAction =
    (act: (browser: Browser, id: number, ...rest: unknown[]) => void) =>
    (event: IpcMainEvent, id: unknown, ...rest: unknown[]) => {
      if (typeof id === "number") act(browsers.for(event.sender), id, ...rest);
    };
  ipcMain.on(
    "browser:navigate",
    tabAction((browser, id, url) => browser.navigate(id, String(url ?? ""))),
  );
  ipcMain.on(
    "browser:back",
    tabAction((browser, id) => browser.back(id)),
  );
  ipcMain.on(
    "browser:forward",
    tabAction((browser, id) => browser.forward(id)),
  );
  ipcMain.on(
    "browser:reload",
    tabAction((browser, id) => browser.reload(id)),
  );
  ipcMain.on(
    "browser:stop",
    tabAction((browser, id) => browser.stop(id)),
  );
  ipcMain.on(
    "browser:select",
    tabAction((browser, id) => browser.select(id)),
  );
  ipcMain.on(
    "browser:close",
    tabAction((browser, id) => browser.close(id)),
  );
  ipcMain.on("browser:bounds", (event, bounds: unknown) => {
    const rect = bounds as { x?: unknown; y?: unknown; width?: unknown; height?: unknown } | null;
    const valid =
      rect &&
      [rect.x, rect.y, rect.width, rect.height].every(
        (value) => typeof value === "number" && Number.isFinite(value),
      );
    // Only the window the pages are in places them: the app's pane, or the
    // popped-out window, never both.
    const browser = browsers.for(event.sender);
    if (!browser.hostedBy(event.sender)) return;
    browser.setBounds(
      valid
        ? {
            x: Math.round(rect.x as number),
            y: Math.round(rect.y as number),
            width: Math.max(0, Math.round(rect.width as number)),
            height: Math.max(0, Math.round(rect.height as number)),
          }
        : null,
    );
  });
}
