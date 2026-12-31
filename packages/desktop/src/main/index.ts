// The Abacus desktop main process: windows, and one `abacus app-server` per
// window. Everything a turn does happens in that child process; this file
// only routes frames between it and the window that owns it.

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session as electronSession,
  shell,
  webContents,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { ServerMessage, WorkspaceSession } from "@abacus/ui/bridge";
import { Sessions } from "./sessions.js";
import { workspaceFromArgv } from "./argv.js";
import { cliSays, compareVersions, detectCli, resolveCli } from "./cli.js";
import { listSessions, mergeProjects } from "./projects.js";
import type { Browser } from "./browser.js";
import { answerBrowserRequests } from "./browserRequests.js";
import { BrowserWindows } from "./browserWindows.js";
import { BROWSER_TOOLS, isBrowserTool, runBrowserTool } from "./browserTools.js";
import { answerEditorRequests } from "./editor.js";
import {
  answerFileRequests,
  PRESENT_TOOL,
  presentFiles,
  registerFileScheme,
  serveFiles,
} from "./files.js";
import { SessionGroups } from "./groups.js";
import { PetMood } from "./petMood.js";
import { PetWindow } from "./petWindow.js";
import { SidebarPins } from "./pins.js";
import { RecentWorkspaces } from "./recent.js";
import { answerTerminalRequests, Terminals } from "./terminal.js";
import { checkUpdates } from "./updates.js";
import { zoomWithKeys } from "./zoom.js";
import {
  createWindow,
  isExternalUrl,
  paintWindow,
  readWindowColors,
  rendererPaths,
} from "./window.js";

const OUT_DIR = join(__dirname, "..");
const DEV_SERVER_URL = process.env.ABACUS_DESKTOP_DEV_URL;

const mood = new PetMood((next) => pet?.setMood(next));

const sessions = new Sessions({
  frame(contents, id, server, frame) {
    mood.hear(id, frame);
    // The agent driving the browser, or showing the person files: answered
    // here, where the browser is.
    if (frame.kind === "request" && frame.method === "tool/call") {
      const { name, arguments: args } = (frame.params ?? {}) as {
        name?: string;
        arguments?: Record<string, unknown>;
      };
      const browsing = isBrowserTool(name);
      if (browsing && !contents.isDestroyed()) contents.send("browser:show");
      const answer = browsing
        ? runBrowserTool(browserFor(contents), name!, args ?? {})
        : name === PRESENT_TOOL.name && presentFiles(server.workspace, args ?? {});
      if (answer) {
        void answer.then((answer) => server.running && server.respond(frame.id, answer));
        return;
      }
    }
    send(contents, { ...frame, server: id });
  },
  gone: (id) => mood.gone(id),
  exit: (contents, id, code, tail) => send(contents, { kind: "exit", code, tail, server: id }),
  log(line) {
    if (DEV_SERVER_URL) console.error(`[abacus] ${line}`);
  },
});
/** Load the same renderer into `window`, or the lightweight `pet.html` entry for the pet. */
function loadPart(window: BrowserWindow, part: "browser" | "pet"): void {
  if (part === "pet") {
    if (DEV_SERVER_URL) void window.loadURL(`${DEV_SERVER_URL}/pet.html`);
    else void window.loadFile(rendererPaths(OUT_DIR).petHtml);
    return;
  }
  if (DEV_SERVER_URL) void window.loadURL(`${DEV_SERVER_URL}#${part}`);
  else void window.loadFile(rendererPaths(OUT_DIR).rendererHtml, { hash: part });
}

/** Each window's browser, made when first used, and the window it pops out into. */
const browsers = new BrowserWindows(rendererPaths(OUT_DIR).preload, (window) =>
  loadPart(window, "browser"),
);
const browserFor = (contents: WebContents): Browser => browsers.for(contents);

/** The app's own windows, without the pet's. */
const appWindows = (): BrowserWindow[] =>
  BrowserWindow.getAllWindows().filter((window) => !window.isDestroyed() && !pet?.owns(window));

/** Every window shows the same sidebar; the one that changed it already knows. */
function tellOtherWindows(sender: WebContents, channel: string, value: unknown): void {
  for (const window of appWindows()) {
    if (window.webContents !== sender && !window.webContents.isDestroyed()) {
      window.webContents.send(channel, value);
    }
  }
}

/**
 * Where chats live: a folder of their own, opened with `app-server --chat`,
 * so a chat has no project's files to work on.
 */
let chatsDir = "";
/** The first CLI that holds a chat. */
const CHAT_CLI = "0.7.6";

/** The project each window has open; outlives an app server that crashed. */
const windowWorkspaces = new Map<number, string>();
let recent: RecentWorkspaces;
let groups: SessionGroups;
let pins: SidebarPins;
/** The desktop pet; null until the app is ready. */
let pet: PetWindow | null = null;
let terminals: Promise<Terminals> | null = null;
/** The terminal running `abacus update`, while one does: two installers at once would trip over each other. */
let updateTerminal: number | null = null;

/**
 * The terminal host, loaded on first use: the pty module is native, and a
 * platform without a prebuilt binary should lose the terminal pane, not the
 * whole app.
 */
function terminalHost(): Promise<Terminals> {
  terminals ??= import("@lydell/node-pty").then(({ spawn }) => {
    const host = new Terminals(spawn);
    host.on("event", (owner, event) => {
      if (event.kind === "exit" && event.id === updateTerminal) updateTerminal = null;
      const contents = webContents.fromId(owner);
      if (contents && !contents.isDestroyed()) contents.send("terminal:event", event);
    });
    return host;
  });
  return terminals;
}

function closeTerminals(owner: number): void {
  void terminals?.then((host) => host.closeAll(owner)).catch(() => {});
}

function openWindow(workspace?: string): BrowserWindow {
  const window = createWindow({
    ...rendererPaths(OUT_DIR),
    devServerUrl: DEV_SERVER_URL,
    colors: readWindowColors(windowColorsFile()),
  });
  zoomWithKeys(window, join(app.getPath("userData"), "zoom.json"));
  const id = window.webContents.id;
  if (workspace) {
    // The renderer asks for its launch workspace once it is ready to listen.
    launchWorkspaces.set(id, workspace);
  }
  window.on("closed", () => {
    sessions.closeWindow(id);
    closeTerminals(id);
    browsers.closeFor(id);
    windowWorkspaces.delete(id);
    launchWorkspaces.delete(id);
    // The pet keeps nobody waiting: the app ends with its last window.
    if (appWindows().length === 0) pet?.close();
  });
  void pet?.start();
  return window;
}

/** Bring the app forward, or open it again where it can be running without a window. */
function showApp(petSettings: boolean): void {
  const window = appWindows()[0] ?? openWindow();
  if (window.isMinimized()) window.restore();
  if (!window.isVisible()) window.show();
  window.focus();
  if (petSettings) window.webContents.send("pets:settings");
}

const launchWorkspaces = new Map<number, string>();

const windowColorsFile = () => join(app.getPath("userData"), "window-colors.json");

function send(contents: WebContents, message: ServerMessage): void {
  if (!contents.isDestroyed()) contents.send("abacus:message", message);
}

/** What the window calls a workspace: the folder's name, or "Chats". */
function nameOf(workspace: string): string {
  return workspace === chatsDir ? "Chats" : basename(workspace) || workspace;
}

/** Open `path` (or the chats) in the window, keeping the thread it showed running when `keep`. */
async function openWorkspace(
  event: IpcMainInvokeEvent,
  path: unknown,
  keep: unknown,
): Promise<WorkspaceSession> {
  const chat = path === chatsDir;
  if (chat) mkdirSync(chatsDir, { recursive: true });
  if (typeof path !== "string" || !existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error("that folder no longer exists");
  }
  const bin = resolveCli();
  if (!bin) throw new Error("the abacus CLI is not installed");
  if (chat) {
    const cli = await detectCli();
    if (cli.state === "missing" || compareVersions(cli.version, CHAT_CLI) < 0)
      throw new Error(`Chats need abacus ${CHAT_CLI} or newer. Update it in Settings, About.`);
  }
  const contents = event.sender;
  // Terminals open in the project; a new project gets new ones.
  if (windowWorkspaces.get(contents.id) !== path) closeTerminals(contents.id);
  windowWorkspaces.set(contents.id, path);
  const server = sessions.start(contents, bin, path, keep === true, chat ? ["--chat"] : []);
  // The chats are not a project to come back to.
  if (!chat) recent.touch(path);
  return { workspace: path, name: nameOf(path), server };
}

/** Show a parked thread again. */
function activateSession(event: IpcMainInvokeEvent, id: unknown, keep: unknown): WorkspaceSession {
  if (typeof id !== "number") throw new Error("id must be a number");
  const contents = event.sender;
  const { workspace } = sessions.activate(contents, id, keep === true);
  if (windowWorkspaces.get(contents.id) !== workspace) closeTerminals(contents.id);
  windowWorkspaces.set(contents.id, workspace);
  return { workspace, name: nameOf(workspace), server: id };
}

function registerIpc(): void {
  ipcMain.handle("app:info", async () => ({
    version: app.getVersion(),
    platform: process.platform,
    cli: await detectCli(),
    chats: chatsDir,
  }));
  ipcMain.handle("cli:detect", () => detectCli());
  ipcMain.handle("cli:checkUpdate", () => cliSays(["update", "--check"], 30_000));
  ipcMain.handle("updates:check", async () => {
    const cli = await detectCli();
    return checkUpdates(app.getVersion(), cli.state === "missing" ? null : cli.version);
  });

  ipcMain.handle("workspace:recent", () => recent.existing());
  ipcMain.handle("projects:list", async () => {
    const bin = resolveCli();
    const listing = bin ? await listSessions(bin) : null;
    // An older CLI cannot list every workspace; the renderer then falls back
    // to the open project's own thread list.
    if (!listing) return null;
    return mergeProjects(listing, recent.list(), (path) => existsSync(path));
  });
  ipcMain.handle("groups:list", () => groups.list());
  ipcMain.handle("groups:save", (event, value: unknown) => {
    const saved = groups.save(value);
    tellOtherWindows(event.sender, "groups:changed", saved);
    return saved;
  });
  ipcMain.handle("pins:list", () => pins.list());
  ipcMain.handle("pins:save", (event, value: unknown) => {
    const saved = pins.save(value);
    tellOtherWindows(event.sender, "pins:changed", saved);
    return saved;
  });
  ipcMain.handle("sync:status", () => cliSays(["sync", "status"], 20_000));
  ipcMain.handle("workspace:forget", (_event, path: unknown) =>
    typeof path === "string" ? recent.forget(path) : recent.list(),
  );
  ipcMain.handle("workspace:pick", async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: "Open a project folder",
      properties: ["openDirectory", "createDirectory"] as const,
    };
    const result = window
      ? await dialog.showOpenDialog(window, { ...options, properties: [...options.properties] })
      : await dialog.showOpenDialog({ ...options, properties: [...options.properties] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.handle("workspace:launch", (event) => launchWorkspaces.get(event.sender.id) ?? null);
  ipcMain.handle("workspace:open", openWorkspace);
  ipcMain.handle("session:activate", activateSession);
  ipcMain.handle("session:stop", (event, id: unknown) => {
    if (typeof id === "number") sessions.stop(event.sender, id);
  });
  ipcMain.handle("workspace:close", (event) => {
    sessions.stopActive(event.sender);
    closeTerminals(event.sender.id);
    windowWorkspaces.delete(event.sender.id);
  });
  ipcMain.handle("window:new", (_event, path: unknown) => {
    openWindow(typeof path === "string" ? path : undefined);
  });

  ipcMain.on("window:paint", (event, colors: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window) paintWindow(window, colors, windowColorsFile());
  });

  ipcMain.handle("abacus:request", async (event, method: unknown, params: unknown, id: unknown) => {
    if (typeof method !== "string") throw new Error("method must be a string");
    const session = sessions.get(event.sender, typeof id === "number" ? id : undefined);
    const result = await session.request(method, params ?? {});
    // Lend the agent the browser, where the app server takes tools from us.
    if (
      method === "initialize" &&
      (result as { capabilities?: Record<string, boolean> })?.capabilities?.clientTools
    ) {
      await session
        .request("tools/register", { tools: [...BROWSER_TOOLS, PRESENT_TOOL] })
        .catch(() => {});
    }
    return result;
  });

  answerBrowserRequests(browsers);
  ipcMain.handle("abacus:respond", (event, id: unknown, result: unknown, server: unknown) => {
    if (typeof id !== "string" && typeof id !== "number")
      throw new Error("id must be a string or number");
    const which = typeof server === "number" ? server : undefined;
    sessions.get(event.sender, which).respond(id, result);
    const answering = sessions.idOf(event.sender, which);
    if (answering !== null) mood.answered(answering, id);
  });

  // `run: "update"` runs `abacus update` in the terminal instead of a shell:
  // in a terminal, the installer can ask for the password a package needs.
  // It is the only command a window may ask for by name.
  ipcMain.handle("terminal:open", async (event, cols: unknown, rows: unknown, run: unknown) => {
    const update = run === "update";
    const workspace = windowWorkspaces.get(event.sender.id);
    if (!workspace && !update) throw new Error("open a project first");
    const bin = update ? resolveCli() : null;
    if (update && !bin) throw new Error("the abacus CLI is not installed");
    if (update && updateTerminal !== null) throw new Error("an update is already running");
    let host: Terminals;
    try {
      host = await terminalHost();
    } catch (error) {
      terminals = null;
      throw new Error(
        `the terminal is not available on this system (${error instanceof Error ? error.message : error})`,
      );
    }
    if (!bin) return host.open(event.sender.id, workspace ?? homedir(), Number(cols), Number(rows));
    if (updateTerminal !== null) throw new Error("an update is already running");
    updateTerminal = host.open(
      event.sender.id,
      workspace ?? homedir(),
      Number(cols),
      Number(rows),
      {
        file: bin,
        args: ["update"],
      },
    );
    return updateTerminal;
  });
  answerTerminalRequests(() => terminals);

  ipcMain.handle("shell:openExternal", (_event, url: unknown) => {
    if (typeof url === "string" && isExternalUrl(url)) return shell.openExternal(url);
  });
  answerFileRequests(browserFor);
  answerEditorRequests();
  ipcMain.handle("shell:reveal", async (_event, path: unknown) => {
    if (typeof path !== "string" || !existsSync(path)) return;
    // A folder opens in the file manager; a file is shown selected in its folder.
    if (statSync(path).isDirectory()) await shell.openPath(path);
    else shell.showItemInFolder(path);
  });
}

registerFileScheme();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv, workingDirectory) => {
    const workspace = workspaceFromArgv(argv, workingDirectory, app.isPackaged);
    if (workspace) openWindow(workspace);
    // A window still waiting for its page to draw is shown now, not focused unseen.
    else showApp(false);
  });

  void app
    .whenReady()
    .then(() => {
      recent = RecentWorkspaces.in(app.getPath("userData"));
      groups = SessionGroups.in(app.getPath("userData"));
      pins = SidebarPins.in(app.getPath("userData"));
      chatsDir = join(app.getPath("userData"), "chats");
      serveFiles(electronSession.defaultSession);
      pet = new PetWindow(
        rendererPaths(OUT_DIR).preload,
        (window) => loadPart(window, "pet"),
        showApp,
        appWindows,
      );
      registerIpc();
      pet.answerRequests();
      openWindow(workspaceFromArgv(process.argv, process.cwd(), app.isPackaged));
      app.on("activate", () => {
        if (appWindows().length === 0) openWindow();
      });
    })
    .catch((error: unknown) => {
      // Said and ended: an app left running without a window would keep the
      // single-instance lock, and every later launch would hand over to it.
      const what = error instanceof Error ? (error.stack ?? error.message) : String(error);
      dialog.showErrorBox("Abacus could not start", what);
      app.exit(1);
    });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    sessions.stopAll();
    pet?.close();
    mood.dispose();
  });
}
