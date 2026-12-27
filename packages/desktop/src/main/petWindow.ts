// The desktop pet: a small see-through window that stays above the others
// and shows what abacus is doing. Off until the person turns it on in
// settings. It is not one of the app's windows: closing the last of those
// ends the app, pet or no pet.

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  screen,
  type IpcMainInvokeEvent,
  type Rectangle,
} from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { PetSettings, PetShelf, PetView } from "@abacus/ui/bridge";
import { CELL } from "@abacus/ui/pets";
import { BUILT_IN, PetLibrary } from "./petLibrary.js";
import type { Mood } from "./petMood.js";

/** How wide the pet is drawn; its height follows. */
const WIDTHS: Record<PetSettings["size"], number> = { small: 72, medium: 104, large: 144 };
/** How often a held pet follows the pointer, and an idle one looks for it. */
const FOLLOW_MS = 16;
const LOOK_MS = 150;
/** Kept between the pet and the screen's edge at first. */
const MARGIN = 24;

interface Kept extends PetSettings {
  at: { x: number; y: number } | null;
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

export class PetWindow {
  readonly #file: string;
  readonly #library: PetLibrary;
  #kept: Kept;
  #window: BrowserWindow | null = null;
  #sheet: { url: string; version: 1 | 2 } | null = null;
  #name = BUILT_IN.name;
  #mood: Mood = "idle";
  #look: PetView["look"] = null;
  #following: ReturnType<typeof setInterval> | null = null;
  #looking: ReturnType<typeof setInterval> | null = null;

  constructor(
    readonly preload: string,
    /** Load the renderer in pet mode into `window`. */
    readonly load: (window: BrowserWindow) => void,
    /** Bring the app forward, at `settings` when asked to. */
    readonly openApp: (settings: boolean) => void,
    /** The app's own windows, which show the settings. */
    readonly appWindows: () => BrowserWindow[],
  ) {
    const data = app.getPath("userData");
    this.#file = join(data, "pet.json");
    this.#library = new PetLibrary(join(data, "pets"), join(homedir(), ".codex", "pets"));
    this.#kept = petSettings(readJson(this.#file));
  }

  owns(window: BrowserWindow): boolean {
    return window === this.#window;
  }

  /** Wayland lets no window place itself, stay on top, or see the pointer. */
  get #placedBySystem(): boolean {
    return (
      process.platform === "linux" &&
      process.env.XDG_SESSION_TYPE === "wayland" &&
      app.commandLine.getSwitchValue("ozone-platform") !== "x11"
    );
  }

  get #size(): { width: number; height: number } {
    const width = WIDTHS[this.#kept.size];
    return { width, height: Math.round((width * CELL.height) / CELL.width) };
  }

  async shelf(): Promise<PetShelf> {
    const { shown, pet, size } = this.#kept;
    const pets = await this.#library.list();
    return { shown, pet, size, pets, placedBySystem: this.#placedBySystem };
  }

  /** Show the pet if it is meant to be and is not there yet. */
  async start(): Promise<void> {
    if (!this.#kept.shown || this.#window) return;
    await this.#dress();
    if (!this.#window && this.appWindows().length > 0) this.#open();
  }

  setMood(mood: Mood): void {
    this.#mood = mood;
    this.#lookAround();
    this.#tell();
  }

  close(): void {
    this.#window?.destroy();
  }

  async #change(settings: unknown): Promise<PetShelf> {
    const said = (settings ?? {}) as Partial<PetSettings>;
    const next = petSettings({ ...this.#kept, ...said });
    const pets = await this.#library.list();
    if (!pets.some((pet) => pet.id === next.pet)) next.pet = BUILT_IN.id;
    const resized = next.size !== this.#kept.size;
    this.#kept = next;
    this.#save();
    await this.#dress();
    if (!next.shown) this.close();
    else if (!this.#window) this.#open();
    else if (resized) this.#window.setBounds({ ...this.#place(), ...this.#size });
    this.#lookAround();
    this.#tell();
    const shelf = await this.shelf();
    for (const window of this.appWindows()) window.webContents.send("pets:shelf", shelf);
    return shelf;
  }

  /** Load the chosen pet's sheet. */
  async #dress(): Promise<void> {
    const { pet } = this.#kept;
    this.#sheet = await this.#library.sheet(pet);
    // One whose files are gone or broken: the built-in pet stands in.
    this.#name =
      (this.#sheet && (await this.#library.list()).find((one) => one.id === pet)?.name) ||
      BUILT_IN.name;
  }

  #save(): void {
    try {
      mkdirSync(dirname(this.#file), { recursive: true });
      writeFileSync(this.#file, JSON.stringify(this.#kept, null, 2));
    } catch {
      // The choice still holds until the app closes.
    }
  }

  #place(): { x: number; y: number } {
    const size = this.#size;
    const { at } = this.#kept;
    const area = (at ? screen.getDisplayNearestPoint(at) : screen.getPrimaryDisplay()).workArea;
    const corner = {
      x: area.x + area.width - size.width - MARGIN,
      y: area.y + area.height - size.height - MARGIN,
    };
    return keptWithin(at ?? corner, size, area);
  }

  #open(): void {
    const window = new BrowserWindow({
      ...this.#place(),
      ...this.#size,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      // Clicking the pet does not take the keyboard from what the person is typing in.
      focusable: this.#placedBySystem,
      show: false,
      title: "Abacus pet",
      webPreferences: {
        preload: this.preload,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    window.setAlwaysOnTop(true, "floating");
    if (process.platform === "darwin") {
      window.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
    }
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.once("ready-to-show", () => {
      if (!window.isDestroyed()) window.showInactive();
    });
    window.on("closed", () => {
      if (this.#window !== window) return;
      this.#window = null;
      this.#hold(false);
      this.#lookAround();
    });
    this.#window = window;
    this.load(window);
    this.#lookAround();
  }

  #view(): PetView {
    return {
      sheet: this.#sheet?.url ?? null,
      name: this.#name,
      mood: this.#mood,
      look: this.#look,
      placedBySystem: this.#placedBySystem,
    };
  }

  #tell(): void {
    this.#window?.webContents.send("pets:view", this.#view());
  }

  #hold(held: boolean): void {
    if (this.#following) clearInterval(this.#following);
    this.#following = null;
    const window = this.#window;
    if (!held || !window || this.#placedBySystem) return;
    const from = screen.getCursorScreenPoint();
    const start = window.getBounds();
    this.#following = setInterval(() => {
      if (window.isDestroyed()) return;
      const now = screen.getCursorScreenPoint();
      const at = { x: start.x + now.x - from.x, y: start.y + now.y - from.y };
      const { workArea } = screen.getDisplayNearestPoint(now);
      // With its size: a window moved between displays of other scales would grow.
      window.setBounds({ ...keptWithin(at, this.#size, workArea), ...this.#size });
    }, FOLLOW_MS);
  }

  #letGo(): void {
    this.#hold(false);
    if (!this.#window || this.#placedBySystem) return;
    const { x, y } = this.#window.getBounds();
    this.#kept.at = { x, y };
    this.#save();
  }

  /** An idle pet that can look watches the pointer; no other needs to know where it is. */
  #lookAround(): void {
    const looks =
      this.#window !== null &&
      this.#mood === "idle" &&
      this.#sheet?.version === 2 &&
      !this.#placedBySystem;
    if (looks && !this.#looking) {
      let last = "";
      this.#looking = setInterval(() => {
        if (!this.#window || this.#window.isDestroyed()) return;
        const { x, y, width, height } = this.#window.getBounds();
        const pointer = screen.getCursorScreenPoint();
        if (last === `${pointer.x},${pointer.y}`) return;
        last = `${pointer.x},${pointer.y}`;
        this.#look = { dx: pointer.x - (x + width / 2), dy: pointer.y - (y + height / 2) };
        this.#window.webContents.send("pets:look", this.#look);
      }, LOOK_MS);
    } else if (!looks && this.#looking) {
      clearInterval(this.#looking);
      this.#looking = null;
      this.#look = null;
    }
  }

  answerRequests(): void {
    ipcMain.handle("pets:shelf", () => this.shelf());
    ipcMain.handle("pets:change", (_event, settings: unknown) => this.#change(settings));
    ipcMain.handle("pets:import", async (event: IpcMainInvokeEvent) => {
      const window = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: "Choose a pet's folder",
        message: "A folder with a pet.json and its sprite sheet",
        properties: ["openDirectory" as const],
      };
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      const folder = result.canceled ? null : result.filePaths[0];
      if (!folder) return this.shelf();
      return this.#change({ pet: await this.#library.importFrom(folder) });
    });
    ipcMain.handle("pets:remove", async (_event, id: unknown) => {
      await this.#library.remove(String(id));
      return this.#change({});
    });
    ipcMain.handle("pets:catalog", (_event, page: unknown, search: unknown) =>
      this.#library.catalog(Number(page), typeof search === "string" ? search : ""),
    );
    ipcMain.handle("pets:install", async (_event, id: unknown) =>
      this.#change({ pet: await this.#library.install(String(id)) }),
    );
    ipcMain.handle("pets:view", () => this.#view());
    ipcMain.on("pets:drag", (_event, held: unknown) =>
      held === true ? this.#hold(true) : this.#letGo(),
    );
    ipcMain.on("pets:openApp", () => this.openApp(false));
    ipcMain.on("pets:menu", () => {
      if (!this.#window) return;
      Menu.buildFromTemplate([
        { label: "Open Abacus", click: () => this.openApp(false) },
        { label: "Pet settings…", click: () => this.openApp(true) },
        { type: "separator" },
        { label: "Hide the pet", click: () => void this.#change({ shown: false }) },
      ]).popup({ window: this.#window });
    });
  }
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
