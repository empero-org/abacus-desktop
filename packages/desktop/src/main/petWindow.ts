// The desktop pet: a small see-through window that stays above the others
// and shows what abacus is doing. Off until the person turns it on in
// settings. It is not one of the app's windows: closing the last of those
// ends the app, pet or no pet.

import { app, BrowserWindow, screen } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { PetSettings, PetShelf, PetView } from "@abacus/ui/bridge";
import { CELL } from "@abacus/ui/pets";
import { allowFile } from "./files.js";
import { startElectronDrag, startElectronLook } from "./petFallback.js";
import { BUILT_IN, PetLibrary } from "./petLibrary.js";
import {
  createPetBrowserWindow,
  defaultCorner,
  keptWithin,
  petSettings,
  popupPetMenu,
  readPetJson,
  registerPetIpc,
  RoamController,
  WIDTHS,
  type Kept,
} from "./petMotion.js";
import type { Mood } from "./petMood.js";

export { keptWithin, petSettings };

export class PetWindow {
  readonly #file: string;
  readonly #library: PetLibrary;
  #kept: Kept;
  #window: BrowserWindow | null = null;
  #sheet: { url: string; version: 1 | 2 } | null = null;
  #name = BUILT_IN.name;
  #mood: Mood = "idle";
  #look: PetView["look"] = null;
  #action: PetView["action"] = null;
  #following: ReturnType<typeof setInterval> | null = null;
  #looking: ReturnType<typeof setInterval> | null = null;
  #queue: Promise<void> = Promise.resolve();
  readonly #roam: RoamController;
  readonly #onDisplayChange = () => this.#clampToDisplay();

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
    this.#library = new PetLibrary(
      join(data, "pets"),
      join(homedir(), ".codex", "pets"),
      fetch,
      join(homedir(), ".abacus", "pets"),
    );
    this.#kept = petSettings(readPetJson(this.#file, readFileSync));
    this.#roam = new RoamController({
      bounds: () => (this.#window && !this.#window.isDestroyed() ? this.#window.getBounds() : null),
      workArea: (pt) => screen.getDisplayNearestPoint(pt).workArea,
      pointer: () => screen.getCursorScreenPoint(),
      move: (x, y) => this.#moveWindow(x, y),
      action: (next) => this.#setAction(next),
    });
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

  /** Built-in Bead is a v2 sheet (1536x2288) with 16-way look rows. */
  get #sheetVersion(): 1 | 2 {
    return this.#sheet?.version ?? 2;
  }

  async shelf(): Promise<PetShelf> {
    const { shown, pet, size, cursorLook, roaming, statusBadge, alwaysOnTop } = this.#kept;
    const pets = await this.#library.list();
    return {
      shown,
      pet,
      size,
      cursorLook,
      roaming,
      statusBadge,
      alwaysOnTop,
      pets,
      placedBySystem: this.#placedBySystem,
    };
  }

  /** Show the pet if it is meant to be and is not there yet. */
  start(): Promise<void> {
    return this.#enqueue(async () => {
      if (!this.#kept.shown || this.#isOpen()) return;
      await this.#dress();
      if (!this.#kept.shown) return;
      if (!this.#isOpen() && this.appWindows().length > 0) this.#open();
    });
  }

  setMood(mood: Mood): void {
    this.#mood = mood;
    this.#syncMotion();
    this.#send("pets:mood", this.#mood, this.#look);
  }

  close(): void {
    this.#hold(false);
    this.#roam.stop();
    this.#stopLook();
    screen.removeListener("display-metrics-changed", this.#onDisplayChange);
    screen.removeListener("display-removed", this.#onDisplayChange);
    const window = this.#window;
    this.#window = null;
    if (window && !window.isDestroyed()) window.destroy();
  }

  #isOpen(): boolean {
    return this.#window !== null && !this.#window.isDestroyed();
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task, task);
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  #change(settings: unknown): Promise<PetShelf> {
    return this.#enqueue(async () => {
      const said = (settings ?? {}) as Partial<PetSettings>;
      const next = petSettings({ ...this.#kept, ...said });
      const pets = await this.#library.list();
      if (!pets.some((pet) => pet.id === next.pet)) next.pet = BUILT_IN.id;
      const resized = next.size !== this.#kept.size;
      const topChanged = next.alwaysOnTop !== this.#kept.alwaysOnTop;
      this.#kept = next;
      this.#save();
      await this.#dress();
      if (!next.shown) {
        this.close();
      } else if (!this.#isOpen()) {
        this.#open();
      } else if (this.#window) {
        if (resized) this.#window.setBounds({ ...this.#place(), ...this.#size });
        if (topChanged && !this.#placedBySystem) {
          this.#window.setAlwaysOnTop(next.alwaysOnTop, "floating");
        }
      }
      this.#syncMotion();
      this.#send("pets:view", this.#view());
      const shelf = await this.shelf();
      for (const window of this.appWindows()) {
        if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
          window.webContents.send("pets:shelf", shelf);
        }
      }
      return shelf;
    });
  }

  /** Load the chosen pet's sheet metadata (streamed over abacus-file://, zero base64 in RAM). */
  async #dress(): Promise<void> {
    const { pet } = this.#kept;
    const file = await this.#library.sheetFile(pet);
    this.#sheet = file ? { url: allowFile(file.path, file.mtimeMs), version: file.version } : null;
    // One whose files are gone or broken: the built-in pet stands in.
    this.#name =
      (this.#sheet && (await this.#library.list()).find((one) => one.id === pet)?.name) ||
      BUILT_IN.name;
  }

  #save(): void {
    try {
      mkdirSync(dirname(this.#file), { recursive: true });
      writeFileSync(this.#file, JSON.stringify(this.#kept, null, 2));
    } catch {}
  }

  #place(): { x: number; y: number } {
    const size = this.#size;
    const { at } = this.#kept;
    const area = (at ? screen.getDisplayNearestPoint(at) : screen.getPrimaryDisplay()).workArea;
    return at ? keptWithin(at, size, area) : defaultCorner(size, area);
  }

  #open(): void {
    const window = createPetBrowserWindow({
      ...this.#place(),
      ...this.#size,
      preload: this.preload,
      alwaysOnTop: this.#kept.alwaysOnTop,
      placedBySystem: this.#placedBySystem,
    });
    window.webContents.on("did-finish-load", () => this.#send("pets:view", this.#view()));
    window.once("ready-to-show", () => {
      if (!window.isDestroyed()) window.showInactive();
    });
    window.on("blur", () => {
      if (this.#following) this.#letGo();
    });
    window.on("closed", () => {
      if (this.#window !== window) return;
      this.#window = null;
      this.#hold(false);
      this.#roam.stop();
      this.#stopLook();
    });
    this.#window = window;
    screen.on("display-metrics-changed", this.#onDisplayChange);
    screen.on("display-removed", this.#onDisplayChange);
    this.load(window);
    this.#syncMotion();
  }

  #view(): PetView {
    return {
      sheet: this.#sheet?.url ?? null,
      name: this.#name,
      mood: this.#mood,
      look: this.#look,
      placedBySystem: this.#placedBySystem,
      statusBadge: this.#kept.statusBadge,
      action: this.#action,
    };
  }

  #send(channel: string, ...args: unknown[]): void {
    const window = this.#window;
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
    window.webContents.send(channel, ...args);
  }

  #setAction(next: PetView["action"]): void {
    if (this.#action === next) return;
    this.#action = next;
    this.#send("pets:action", next);
  }

  #moveWindow(x: number, y: number): void {
    const window = this.#window;
    if (!window || window.isDestroyed()) return;
    window.setPosition(x, y);
  }

  #clampToDisplay(): void {
    const window = this.#window;
    if (!window || window.isDestroyed() || this.#placedBySystem) return;
    const bounds = window.getBounds();
    const area = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y }).workArea;
    const clamped = keptWithin({ x: bounds.x, y: bounds.y }, this.#size, area);
    window.setBounds({ ...clamped, ...this.#size });
    if (this.#kept.at) {
      this.#kept.at = clamped;
      this.#save();
    }
  }

  #hold(held: boolean): void {
    if (this.#following) clearInterval(this.#following);
    this.#following = null;
    const window = this.#window;
    if (!held || !window || window.isDestroyed() || this.#placedBySystem) return;
    this.#roam.stop();
    this.#stopLook();
    this.#following = startElectronDrag(window, this.#size, () => this.#hold(false));
  }

  #letGo(): void {
    const wasHeld = this.#following !== null;
    this.#hold(false);
    if (wasHeld && this.#window && !this.#window.isDestroyed() && !this.#placedBySystem) {
      const { x, y } = this.#window.getBounds();
      this.#kept.at = { x, y };
      this.#save();
    }
    this.#syncMotion();
  }

  #syncMotion(): void {
    const canMove =
      this.#window !== null &&
      !this.#window.isDestroyed() &&
      this.#mood === "idle" &&
      !this.#placedBySystem &&
      this.#following === null;
    this.#roam.setEnabled(canMove && this.#kept.roaming);
    this.#syncLook(canMove && this.#kept.cursorLook && this.#sheetVersion === 2);
  }

  #stopLook(): void {
    if (this.#looking) clearInterval(this.#looking);
    this.#looking = null;
    if (this.#look !== null) {
      this.#look = null;
      this.#send("pets:look", null);
    }
  }

  /** An idle v2 pet that can look watches the pointer and rests after inactivity. */
  #syncLook(enabled: boolean): void {
    if (!enabled || !this.#window || this.#window.isDestroyed()) {
      this.#stopLook();
      return;
    }
    if (this.#looking) return;
    this.#looking = startElectronLook(
      this.#window,
      () => this.#action !== null,
      (nextLook) => {
        this.#look = nextLook;
        this.#send("pets:look", nextLook);
      },
    );
  }

  async #resetPosition(): Promise<void> {
    this.#kept.at = null;
    this.#save();
    if (!this.#window || this.#window.isDestroyed() || this.#placedBySystem) return;
    const corner = defaultCorner(this.#size, screen.getPrimaryDisplay().workArea);
    this.#window.setBounds({ ...corner, ...this.#size });
  }

  #popupMenu(): void {
    const target = this.#window && !this.#window.isDestroyed() ? this.#window : undefined;
    popupPetMenu(target, {
      size: this.#kept.size,
      cursorLook: this.#kept.cursorLook,
      roaming: this.#kept.roaming,
      alwaysOnTop: this.#kept.alwaysOnTop,
      placedBySystem: this.#placedBySystem,
      onOpenApp: () => this.openApp(false),
      onWave: () => this.#send("pets:action", "waving"),
      onSize: (size) => void this.#change({ size }),
      onToggleLook: () => void this.#change({ cursorLook: !this.#kept.cursorLook }),
      onToggleRoam: () => void this.#change({ roaming: !this.#kept.roaming }),
      onToggleTop: () => void this.#change({ alwaysOnTop: !this.#kept.alwaysOnTop }),
      onResetPos: () => void this.#resetPosition(),
      onSettings: () => this.openApp(true),
      onHide: () => void this.#change({ shown: false }),
    });
  }

  answerRequests(): void {
    registerPetIpc({
      shelf: () => this.shelf(),
      change: (settings) => this.#change(settings),
      resetPosition: () => this.#resetPosition(),
      importFrom: (folder) => this.#library.importFrom(folder),
      remove: (id) => this.#library.remove(id),
      catalog: (page, search) => this.#library.catalog(page, search),
      install: (id) => this.#library.install(id),
      view: () => this.#view(),
      drag: (held) => (held ? this.#hold(true) : this.#letGo()),
      openApp: () => this.openApp(false),
      menu: () => {
        if (!this.#window || this.#window.isDestroyed()) return;
        if (this.#following) this.#letGo();
        this.#popupMenu();
      },
    });
  }
}
