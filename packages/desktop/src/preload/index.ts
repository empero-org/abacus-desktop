// The only surface the renderer has onto the machine: a typed bridge to the
// main process. The renderer never sees Node, Electron, or the child process.

import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";
import type {
  AbacusBridge,
  BrowserState,
  PetShelf,
  PetView,
  Pins,
  ServerMessage,
  SessionGroup,
  TerminalEvent,
} from "@abacus/ui/bridge";

const bridge: AbacusBridge = {
  appInfo: () => ipcRenderer.invoke("app:info"),
  detectCli: () => ipcRenderer.invoke("cli:detect"),
  checkForUpdate: () => ipcRenderer.invoke("cli:checkUpdate"),
  checkUpdates: () => ipcRenderer.invoke("updates:check"),

  recentWorkspaces: () => ipcRenderer.invoke("workspace:recent"),
  listProjects: () => ipcRenderer.invoke("projects:list"),
  syncStatus: () => ipcRenderer.invoke("sync:status"),
  forgetWorkspace: (path) => ipcRenderer.invoke("workspace:forget", path),
  pickWorkspace: () => ipcRenderer.invoke("workspace:pick"),
  openWorkspace: (path, keep) => ipcRenderer.invoke("workspace:open", path, keep),
  activateSession: (server, keep) => ipcRenderer.invoke("session:activate", server, keep),
  stopSession: (server) => ipcRenderer.invoke("session:stop", server),
  closeWorkspace: () => ipcRenderer.invoke("workspace:close"),
  newWindow: (path) => ipcRenderer.invoke("window:new", path),
  launchWorkspace: () => ipcRenderer.invoke("workspace:launch"),

  request: (method, params, server) => ipcRenderer.invoke("abacus:request", method, params, server),
  respond: (id, result, server) => ipcRenderer.invoke("abacus:respond", id, result, server),
  onMessage: (listener) => {
    const handler = (_event: IpcRendererEvent, message: ServerMessage) => listener(message);
    ipcRenderer.on("abacus:message", handler);
    return () => ipcRenderer.removeListener("abacus:message", handler);
  },

  openTerminal: (cols, rows, run) => ipcRenderer.invoke("terminal:open", cols, rows, run),
  writeTerminal: (id, data) => ipcRenderer.send("terminal:write", id, data),
  resizeTerminal: (id, cols, rows) => ipcRenderer.send("terminal:resize", id, cols, rows),
  closeTerminal: (id) => ipcRenderer.send("terminal:close", id),
  terminalIdle: (id) => ipcRenderer.invoke("terminal:idle", id),
  onTerminal: (listener) => {
    const handler = (_event: IpcRendererEvent, event: TerminalEvent) => listener(event);
    ipcRenderer.on("terminal:event", handler);
    return () => ipcRenderer.removeListener("terminal:event", handler);
  },

  browser: {
    state: () => ipcRenderer.invoke("browser:state"),
    open: (url) => ipcRenderer.invoke("browser:open", url),
    detectDevServer: () => ipcRenderer.invoke("browser:detect"),
    navigate: (id, url) => ipcRenderer.send("browser:navigate", id, url),
    back: (id) => ipcRenderer.send("browser:back", id),
    forward: (id) => ipcRenderer.send("browser:forward", id),
    reload: (id) => ipcRenderer.send("browser:reload", id),
    stop: (id) => ipcRenderer.send("browser:stop", id),
    select: (id) => ipcRenderer.send("browser:select", id),
    close: (id) => ipcRenderer.send("browser:close", id),
    setBounds: (bounds) => ipcRenderer.send("browser:bounds", bounds),
    popOut: () => ipcRenderer.invoke("browser:popout"),
    dock: () => ipcRenderer.invoke("browser:dock"),
    onState: (listener) => {
      const handler = (_event: IpcRendererEvent, state: BrowserState) => listener(state);
      ipcRenderer.on("browser:state", handler);
      return () => ipcRenderer.removeListener("browser:state", handler);
    },
    onShow: (listener) => {
      const handler = () => listener();
      ipcRenderer.on("browser:show", handler);
      return () => ipcRenderer.removeListener("browser:show", handler);
    },
  },

  groups: {
    list: () => ipcRenderer.invoke("groups:list"),
    save: (groups) => ipcRenderer.invoke("groups:save", groups),
    onChange: (listener) => {
      const handler = (_event: IpcRendererEvent, groups: SessionGroup[]) => listener(groups);
      ipcRenderer.on("groups:changed", handler);
      return () => ipcRenderer.removeListener("groups:changed", handler);
    },
  },

  pins: {
    list: () => ipcRenderer.invoke("pins:list"),
    save: (pins) => ipcRenderer.invoke("pins:save", pins),
    onChange: (listener) => {
      const handler = (_event: IpcRendererEvent, pins: Pins) => listener(pins);
      ipcRenderer.on("pins:changed", handler);
      return () => ipcRenderer.removeListener("pins:changed", handler);
    },
  },

  pets: {
    shelf: () => ipcRenderer.invoke("pets:shelf"),
    change: (settings) => ipcRenderer.invoke("pets:change", settings),
    importPet: () => ipcRenderer.invoke("pets:import"),
    removePet: (id) => ipcRenderer.invoke("pets:remove", id),
    resetPosition: () => ipcRenderer.invoke("pets:resetPosition"),
    catalog: (page, search) => ipcRenderer.invoke("pets:catalog", page, search),
    install: (id) => ipcRenderer.invoke("pets:install", id),
    onShelf: (listener) => {
      const handler = (_event: IpcRendererEvent, shelf: PetShelf) => listener(shelf);
      ipcRenderer.on("pets:shelf", handler);
      return () => ipcRenderer.removeListener("pets:shelf", handler);
    },
    onSettings: (listener) => {
      const handler = () => listener();
      ipcRenderer.on("pets:settings", handler);
      return () => ipcRenderer.removeListener("pets:settings", handler);
    },
    view: () => ipcRenderer.invoke("pets:view"),
    onView: (listener) => {
      const handler = (_event: IpcRendererEvent, view: PetView) => listener(view);
      ipcRenderer.on("pets:view", handler);
      return () => ipcRenderer.removeListener("pets:view", handler);
    },
    onMood: (listener) => {
      const handler = (_event: IpcRendererEvent, mood: PetView["mood"], look: PetView["look"]) =>
        listener(mood, look);
      ipcRenderer.on("pets:mood", handler);
      return () => ipcRenderer.removeListener("pets:mood", handler);
    },
    onAction: (listener) => {
      const handler = (_event: IpcRendererEvent, action: PetView["action"]) => listener(action);
      ipcRenderer.on("pets:action", handler);
      return () => ipcRenderer.removeListener("pets:action", handler);
    },
    onLook: (listener) => {
      const handler = (_event: IpcRendererEvent, look: PetView["look"]) => listener(look);
      ipcRenderer.on("pets:look", handler);
      return () => ipcRenderer.removeListener("pets:look", handler);
    },
    drag: (held) => ipcRenderer.send("pets:drag", held),
    openApp: () => ipcRenderer.send("pets:openApp"),
    menu: () => ipcRenderer.send("pets:menu"),
  },

  files: {
    info: (paths) => ipcRenderer.invoke("files:info", paths),
    text: (path) => ipcRenderer.invoke("files:text", path),
    open: (path) => ipcRenderer.invoke("files:open", path),
    browse: (path) => ipcRenderer.invoke("files:browse", path),
    url: (path) => `abacus-file://local/${encodeURIComponent(path)}`,
  },

  editor: {
    listDir: (workspace, relDir) => ipcRenderer.invoke("editor:listDir", workspace, relDir),
    readFile: (workspace, relPath) => ipcRenderer.invoke("editor:readFile", workspace, relPath),
    writeFile: (workspace, relPath, content) =>
      ipcRenderer.invoke("editor:writeFile", workspace, relPath, content),
    createFile: (workspace, relPath) => ipcRenderer.invoke("editor:createFile", workspace, relPath),
    createDir: (workspace, relPath) => ipcRenderer.invoke("editor:createDir", workspace, relPath),
    listFiles: (workspace) => ipcRenderer.invoke("editor:listFiles", workspace),
  },

  // Electron no longer puts the path on File; only the preload can ask for it.
  pathForFile: (file) => webUtils.getPathForFile(file) || null,

  paintWindow: (colors) => ipcRenderer.send("window:paint", colors),

  openExternal: (url) => ipcRenderer.invoke("shell:openExternal", url),
  revealPath: (path) => ipcRenderer.invoke("shell:reveal", path),
};

contextBridge.exposeInMainWorld("abacus", bridge);
