// Pet placement, saved settings normalization, and gentle autonomous idle roaming.

import {
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  type IpcMainInvokeEvent,
  type Rectangle,
} from "electron";
import type { PetSettings, PetShelf, PetView } from "@abacus/ui/bridge";
import { BUILT_IN } from "./petLibrary.js";

/** How wide the pet is drawn; its height follows. */
export const WIDTHS: Record<PetSettings["size"], number> = { small: 72, medium: 104, large: 144 };
/** Kept between the pet and the screen's edge at first. */
export const MARGIN = 24;
/** Idle cursor-look resets back to breathing after this long without pointer movement. */
export const LOOK_IDLE_MS = 3_000;

export interface Kept extends PetSettings {
  at: { x: number; y: number } | null;
  cursorLook: boolean;
  roaming: boolean;
  statusBadge: boolean;
  alwaysOnTop: boolean;
}

/** Saved settings as they may be relied on; anything unknown is the default. */
export function petSettings(value: unknown): Kept {
  const said = (typeof value === "object" && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const at = said.at as { x?: unknown; y?: unknown } | null | undefined;
  return {
    shown: said.shown === true,
    pet: typeof said.pet === "string" && said.pet ? said.pet : BUILT_IN.id,
    size:
      typeof said.size === "string" && said.size in WIDTHS
        ? (said.size as PetSettings["size"])
        : "medium",
    at: Number.isFinite(at?.x) && Number.isFinite(at?.y) ? (at as { x: number; y: number }) : null,
    cursorLook: said.cursorLook !== false,
    roaming: said.roaming === true,
    statusBadge: said.statusBadge !== false,
    alwaysOnTop: said.alwaysOnTop !== false,
  };
}

/** `at`, moved so a window of `size` lies within `area`. */
export function keptWithin(
  at: { x: number; y: number },
  size: { width: number; height: number },
  area: Rectangle,
): { x: number; y: number } {
  const within = (value: number, low: number, high: number) =>
    Math.round(Math.max(low, Math.min(high, value)));
  return {
    x: within(at.x, area.x, area.x + area.width - size.width),
    y: within(at.y, area.y, area.y + area.height - size.height),
  };
}

export function defaultCorner(
  size: { width: number; height: number },
  area: Rectangle,
): { x: number; y: number } {
  return keptWithin(
    {
      x: area.x + area.width - size.width - MARGIN,
      y: area.y + area.height - size.height - MARGIN,
    },
    size,
    area,
  );
}

const ROAM_TICK_MS = 16;
const ROAM_SPEED_PX_PER_SEC = 56;
const ROAM_EASE_PX = 24;
const POINTER_PAUSE_PAD = 48;

export interface RoamHost {
  bounds(): Rectangle | null;
  workArea(point: { x: number; y: number }): Rectangle;
  pointer(): { x: number; y: number };
  move(x: number, y: number): void;
  action(next: PetView["action"]): void;
}

/** Smooth 60Hz delta-time eased strolls along the cached workArea when idle. */
export class RoamController {
  #tick: ReturnType<typeof setInterval> | null = null;
  #pause: ReturnType<typeof setTimeout> | null = null;
  #targetX: number | null = null;
  #startX = 0;
  #y = 0;
  #width = 0;
  #height = 0;
  #lastSentX = 0;
  #lastTickAt = 0;
  #dir: "running-left" | "running-right" | null = null;
  #active = false;
  #xFloat = 0;

  constructor(
    private readonly host: RoamHost,
    private readonly random: () => number = Math.random,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get running(): boolean {
    return this.#active;
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.#active) return;
    if (!enabled) {
      this.stop();
      return;
    }
    this.#active = true;
    this.#scheduleNext(1_500 + Math.round(this.random() * 2_500));
  }

  stop(): void {
    const wasDir = this.#dir;
    this.#active = false;
    this.#targetX = null;
    this.#dir = null;
    if (this.#tick) clearInterval(this.#tick);
    if (this.#pause) clearTimeout(this.#pause);
    this.#tick = null;
    this.#pause = null;
    if (wasDir !== null) this.host.action(null);
  }

  #scheduleNext(delayMs: number): void {
    if (!this.#active) return;
    if (this.#pause) clearTimeout(this.#pause);
    this.#pause = setTimeout(() => {
      this.#pause = null;
      this.#startWalk();
    }, delayMs);
  }

  #startWalk(): void {
    if (!this.#active) return;
    const rect = this.host.bounds();
    if (!rect) return;
    const area = this.host.workArea({ x: rect.x, y: rect.y });
    const minX = area.x + MARGIN;
    const maxX = Math.max(minX, area.x + area.width - rect.width - MARGIN);
    if (maxX - minX < 32) {
      this.#scheduleNext(8_000);
      return;
    }
    const distance = 60 + Math.round(this.random() * 160);
    const goRight = rect.x <= minX + 20 ? true : rect.x >= maxX - 20 ? false : this.random() >= 0.5;
    const rawTarget = rect.x + (goRight ? distance : -distance);
    const target = Math.max(minX, Math.min(maxX, rawTarget));
    if (Math.abs(target - rect.x) < 16) {
      this.#scheduleNext(6_000);
      return;
    }
    this.#startX = rect.x;
    this.#targetX = target;
    this.#xFloat = rect.x;
    this.#y = rect.y;
    this.#width = rect.width;
    this.#height = rect.height;
    this.#lastSentX = rect.x;
    this.#lastTickAt = this.now();
    this.#setDir(target > rect.x ? "running-right" : "running-left");
    if (this.#tick) clearInterval(this.#tick);
    this.#tick = setInterval(() => this.#step(), ROAM_TICK_MS);
  }

  #step(): void {
    if (!this.#active || this.#targetX === null) return;
    const now = this.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.#lastTickAt) / 1000));
    this.#lastTickAt = now;

    const pointer = this.host.pointer();
    const curX = Math.round(this.#xFloat);
    const nearPointer =
      pointer.x >= curX - POINTER_PAUSE_PAD &&
      pointer.x <= curX + this.#width + POINTER_PAUSE_PAD &&
      pointer.y >= this.#y - POINTER_PAUSE_PAD &&
      pointer.y <= this.#y + this.#height + POINTER_PAUSE_PAD;
    if (nearPointer) {
      this.#setDir(null);
      return;
    }

    const delta = this.#targetX - this.#xFloat;
    const traveled = Math.abs(this.#xFloat - this.#startX);
    const remaining = Math.abs(delta);
    const ease = Math.min(1, Math.max(0.35, Math.min(traveled, remaining) / ROAM_EASE_PX));
    const step = ROAM_SPEED_PX_PER_SEC * ease * dt;

    if (remaining <= step) {
      const finalX = Math.round(this.#targetX);
      if (finalX !== this.#lastSentX) {
        this.#lastSentX = finalX;
        this.host.move(finalX, this.#y);
      }
      this.#targetX = null;
      if (this.#tick) clearInterval(this.#tick);
      this.#tick = null;
      this.#setDir(null);
      this.#scheduleNext(6_000 + Math.round(this.random() * 8_000));
      return;
    }

    this.#setDir(delta > 0 ? "running-right" : "running-left");
    this.#xFloat += Math.sign(delta) * step;
    const nextX = Math.round(this.#xFloat);
    if (nextX !== this.#lastSentX) {
      this.#lastSentX = nextX;
      this.host.move(nextX, this.#y);
    }
  }

  #setDir(next: "running-left" | "running-right" | null): void {
    if (this.#dir === next) return;
    this.#dir = next;
    this.host.action(next);
  }
}

export function createPetBrowserWindow(opts: {
  x: number;
  y: number;
  width: number;
  height: number;
  preload: string;
  alwaysOnTop: boolean;
  placedBySystem: boolean;
}): BrowserWindow {
  const window = new BrowserWindow({
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: opts.alwaysOnTop,
    focusable: opts.placedBySystem,
    show: false,
    title: "Abacus pet",
    webPreferences: {
      preload: opts.preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      webgl: false,
      v8CacheOptions: "none",
    },
  });
  if (opts.alwaysOnTop) window.setAlwaysOnTop(true, "floating");
  if (process.platform === "darwin") {
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  return window;
}

export function readPetJson(file: string, readFile: (p: string, enc: "utf8") => string): unknown {
  try {
    return JSON.parse(readFile(file, "utf8"));
  } catch {
    return null;
  }
}

export function buildPetMenuTemplate(opts: {
  size: PetSettings["size"];
  cursorLook: boolean;
  roaming: boolean;
  alwaysOnTop: boolean;
  placedBySystem: boolean;
  onOpenApp: () => void;
  onWave: () => void;
  onSize: (size: PetSettings["size"]) => void;
  onToggleLook: () => void;
  onToggleRoam: () => void;
  onToggleTop: () => void;
  onResetPos: () => void;
  onSettings: () => void;
  onHide: () => void;
}): Electron.MenuItemConstructorOptions[] {
  const sizeItem = (
    value: PetSettings["size"],
    label: string,
  ): Electron.MenuItemConstructorOptions => ({
    label,
    type: "radio",
    checked: opts.size === value,
    click: () => opts.onSize(value),
  });
  return [
    { label: "Open Abacus", click: opts.onOpenApp },
    { label: "Wave", click: opts.onWave },
    {
      label: "Size",
      submenu: [
        sizeItem("small", "Small"),
        sizeItem("medium", "Medium"),
        sizeItem("large", "Large"),
      ],
    },
    {
      label: "Follow cursor",
      type: "checkbox",
      checked: opts.cursorLook,
      click: opts.onToggleLook,
    },
    ...(!opts.placedBySystem
      ? [
          {
            label: "Roam on desktop",
            type: "checkbox" as const,
            checked: opts.roaming,
            click: opts.onToggleRoam,
          },
          {
            label: "Always on top",
            type: "checkbox" as const,
            checked: opts.alwaysOnTop,
            click: opts.onToggleTop,
          },
          { label: "Reset position", click: opts.onResetPos },
        ]
      : []),
    { type: "separator" },
    { label: "Pet settings…", click: opts.onSettings },
    { label: "Hide the pet", click: opts.onHide },
  ];
}

export function popupPetMenu(
  target: BrowserWindow | undefined,
  opts: Parameters<typeof buildPetMenuTemplate>[0],
): void {
  Menu.buildFromTemplate(buildPetMenuTemplate(opts)).popup(target ? { window: target } : {});
}

export async function pickPetFolder(event: IpcMainInvokeEvent): Promise<string | null> {
  const window = BrowserWindow.fromWebContents(event.sender);
  const options = {
    title: "Choose a pet's folder",
    message: "A folder with a pet.json and its sprite sheet",
    properties: ["openDirectory" as const],
  };
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
}

export function registerPetIpc(handlers: {
  shelf: () => Promise<PetShelf>;
  change: (settings: unknown) => Promise<PetShelf>;
  resetPosition: () => Promise<void>;
  importFrom: (folder: string) => Promise<string>;
  remove: (id: string) => Promise<void>;
  catalog: (page: number, search: string) => Promise<{ pets: unknown[]; pages: number }>;
  install: (id: string) => Promise<string>;
  view: () => PetView;
  drag: (held: boolean) => void;
  openApp: () => void;
  menu: () => void;
}): void {
  ipcMain.handle("pets:shelf", () => handlers.shelf());
  ipcMain.handle("pets:change", (_event, settings: unknown) => handlers.change(settings));
  ipcMain.handle("pets:resetPosition", () => handlers.resetPosition());
  ipcMain.handle("pets:import", async (event) => {
    const folder = await pickPetFolder(event);
    return folder ? handlers.change({ pet: await handlers.importFrom(folder) }) : handlers.shelf();
  });
  ipcMain.handle("pets:remove", async (_event, id: unknown) => {
    await handlers.remove(String(id));
    return handlers.change({});
  });
  ipcMain.handle("pets:catalog", (_event, page: unknown, search: unknown) =>
    handlers.catalog(Number(page), typeof search === "string" ? search : ""),
  );
  ipcMain.handle("pets:install", async (_event, id: unknown) =>
    handlers.change({ pet: await handlers.install(String(id)) }),
  );
  ipcMain.handle("pets:view", () => handlers.view());
  ipcMain.on("pets:drag", (_event, held: unknown) => handlers.drag(held === true));
  ipcMain.on("pets:openApp", () => handlers.openApp());
  ipcMain.on("pets:menu", () => handlers.menu());
}
