// The contract between a window and its Electron main process.
//
// Types only: the preload script implements it with `contextBridge`, the
// renderer reads it from `window.abacus`, and the main process answers the
// channels. Nothing here may import Node or Electron, because the renderer
// compiles against it too.

export type RequestId = number | string;

/** Frames the main process forwards from `abacus app-server`. Replies to the window's own requests are not forwarded. */
/** `server`: which of the window's app servers sent it (see `WorkspaceSession`). */
export type ServerMessage = (
  | { kind: "notification"; method: string; params: unknown }
  | { kind: "request"; id: RequestId; method: string; params: unknown }
  | { kind: "exit"; code: number | null; tail: string }
) & { server?: number };

export type CliStatus =
  | { state: "ready"; path: string; version: string }
  | { state: "outdated"; path: string; version: string; minimum: string }
  | { state: "missing" };

export interface RecentWorkspace {
  path: string;
  name: string;
  openedAt: string;
}

export interface AppInfo {
  version: string;
  platform: "darwin" | "linux" | "win32" | string;
  cli: CliStatus;
  /** The folder chats run in; its sessions are the chats, not a project's. */
  chats?: string;
}

/** One saved abacus session, as `abacus sessions --json` lists it. */
export interface ProjectSession {
  id: string;
  title: string;
  model: string;
  updatedAt: string;
  messageCount: number;
  /** The session this one was forked from; absent from an older CLI. */
  forkedFrom?: string | null;
  /** Open in an abacus right now (a terminal or a window); absent when closed. */
  live?: SessionLive | null;
}

export interface SessionLive {
  /** `working` while a turn runs there. */
  state: "working" | "idle";
  /** What has it open: `tui`, `desktop` or `headless`. */
  frontEnd?: string;
}

/**
 * A group made in the sidebar. It gathers sessions from any project, and a
 * session sits in at most one group.
 */
export interface SessionGroup {
  id: string;
  name: string;
  /** Session ids, the most recently added first. */
  sessions: string[];
  collapsed?: boolean;
}

/** The sidebar's groups, kept by the main process and shared by every window. */
export interface GroupsBridge {
  list(): Promise<SessionGroup[]>;
  /** Replace every group; the other windows hear about it through `onChange`. */
  save(groups: SessionGroup[]): Promise<SessionGroup[]>;
  onChange(listener: (groups: SessionGroup[]) => void): () => void;
}

/** What the sidebar keeps at the top, the most recently pinned first. */
export interface Pins {
  /** Session ids, shown above the groups and the projects. */
  sessions: string[];
  /** Project paths, listed before the other projects. */
  projects: string[];
}

/** The sidebar's pins, kept and shared like the groups. */
export interface PinsBridge {
  list(): Promise<Pins>;
  save(pins: Pins): Promise<Pins>;
  onChange(listener: (pins: Pins) => void): () => void;
}

/** A pet that can sit on the desktop. */
export interface Pet {
  id: string;
  name: string;
  description: string;
  /** Who made it, as its author signed it; null for one that does not say. */
  author: string | null;
  /** Where it comes from: the app, its pets folder, Codex's, or ~/.abacus/pets. */
  source: "builtin" | "abacus" | "codex" | "local";
  /** Still poster thumbnail as a data: URL, if available. */
  preview?: string | null;
  /** Sprite sheet version (v2 supports 16-direction cursor looking). */
  version?: 1 | 2;
}

export interface PetSettings {
  shown: boolean;
  /** The chosen pet's id. */
  pet: string;
  size: "small" | "medium" | "large";
  cursorLook?: boolean;
  roaming?: boolean;
  statusBadge?: boolean;
  alwaysOnTop?: boolean;
}

/** The pets there are, and the settings; what the settings page shows. */
export interface PetShelf extends PetSettings {
  pets: Pet[];
  /** The system decides where the pet sits and what covers it (Wayland). */
  placedBySystem: boolean;
  cursorLook: boolean;
  roaming: boolean;
  statusBadge: boolean;
  alwaysOnTop: boolean;
}

/** A pet in the online catalog (codex-pets.net). */
export interface CatalogPet {
  id: string;
  name: string;
  description: string;
  author: string | null;
  /** A still picture, as a data: URL; null when it did not load. */
  picture: string | null;
  installed: boolean;
}

/** What the pet's own window draws. */
export interface PetView {
  /** The sprite sheet as a data: URL; null for the built-in pet, whose sheet the renderer has. */
  sheet: string | null;
  name: string;
  mood: "idle" | "working" | "waiting" | "done" | "failed";
  /** Where the pointer is from the pet, for one that can look at it; null when it need not. */
  look: { dx: number; dy: number } | null;
  placedBySystem: boolean;
  statusBadge: boolean;
  action: "running-left" | "running-right" | "waving" | null;
}

/** The desktop pet: a small window of its own that shows what abacus is doing. */
export interface PetsBridge {
  shelf(): Promise<PetShelf>;
  change(settings: Partial<PetSettings>): Promise<PetShelf>;
  /** Pick a folder with a `pet.json` and its sprite sheet; the shelf as it was when cancelled. */
  importPet(): Promise<PetShelf>;
  removePet(id: string): Promise<PetShelf>;
  resetPosition?(): Promise<void>;
  /** A page of the online catalog. Nothing is fetched until this is called. */
  catalog(page: number, search: string): Promise<{ pets: CatalogPet[]; pages: number }>;
  install(id: string): Promise<PetShelf>;
  onShelf(listener: (shelf: PetShelf) => void): () => void;
  /** The pet's own menu asked for its settings. */
  onSettings(listener: () => void): () => void;

  /** For the pet's own window. */
  view(): Promise<PetView>;
  onView(listener: (view: PetView) => void): () => void;
  /** Lightweight mood + look update without re-sending multi-MB sprite sheet data. */
  onMood?(listener: (mood: PetView["mood"], look: PetView["look"]) => void): () => void;
  /** Transient or roaming action pushed by the main process. */
  onAction?(listener: (action: PetView["action"]) => void): () => void;
  /** The pointer moved, for an idle pet that can look at it. */
  onLook(listener: (look: PetView["look"]) => void): () => void;
  /** The pet is held and follows the pointer until it is let go. */
  drag(held: boolean): void;
  /** Bring the app forward. */
  openApp(): void;
  menu(): void;
}

/** An entry in a workspace folder, for the code editor's file browser. */
export interface EditorDirEntry {
  name: string;
  /** Path relative to the workspace root, using `/` separators. */
  path: string;
  isDir: boolean;
  size: number;
}

export interface EditorFileContent {
  content: string;
  path: string;
  size: number;
  mtimeMs: number;
}

/** Workspace-confined file access for the built-in code editor. */
export interface EditorBridge {
  listDir(workspace: string, relDir?: string): Promise<EditorDirEntry[]>;
  readFile(workspace: string, relPath: string): Promise<EditorFileContent | null>;
  writeFile(workspace: string, relPath: string, content: string): Promise<{ mtimeMs: number }>;
  createFile(workspace: string, relPath: string): Promise<void>;
  createDir(workspace: string, relPath: string): Promise<void>;
  listFiles(workspace: string): Promise<string[]>;
}

/** A file a card in the transcript shows (`present_files`). */
export interface ShownFile {
  path: string;
  name: string;
  /** Bytes; null when the file is gone. */
  size: number | null;
}

/** The files cards show: what they are, their text, and opening them. */
export interface FilesBridge {
  /** What each file is; asking lets the window read it. */
  info(paths: string[]): Promise<ShownFile[]>;
  /** The start of a text file, for a preview; null for one that is not text. */
  text(path: string): Promise<{ text: string; truncated: boolean } | null>;
  /** Open in the app the system opens it with. */
  open(path: string): Promise<void>;
  /** Open in the window's browser. */
  browse(path: string): Promise<void>;
  /** Where the window loads it from (images, audio, video). */
  url(path: string): string;
}

/**
 * A project in the sidebar: a folder with abacus sessions on this machine
 * (synced from another device included), or one opened here that has none yet.
 */
export interface Project {
  path: string;
  name: string;
  /** False for a project synced from another device whose folder is not here. */
  exists: boolean;
  sessions: ProjectSession[];
  /** Last activity: the newest session, or when the folder was last opened here. */
  activeAt: string;
}

/** The window's browser, as its pane shows it. */
export interface BrowserTab {
  id: number;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export interface BrowserState {
  tabs: BrowserTab[];
  active: number | null;
  /** The agent is driving the browser right now. */
  agent: boolean;
  /** The pages are in a window of their own rather than the app's pane. */
  poppedOut?: boolean;
}

export interface BrowserBridge {
  state(): Promise<BrowserState>;
  /** Open a tab, at `url` when given; resolves to its id. */
  open(url?: string): Promise<number>;
  /** A dev server listening on a usual localhost port, to preview; null when none answers. */
  detectDevServer(): Promise<string | null>;
  navigate(id: number, url: string): void;
  back(id: number): void;
  forward(id: number): void;
  reload(id: number): void;
  stop(id: number): void;
  select(id: number): void;
  close(id: number): void;
  /** Where the page goes, in window coordinates; null hides it. */
  setBounds(bounds: { x: number; y: number; width: number; height: number } | null): void;
  onState(listener: (state: BrowserState) => void): () => void;
  /** Something to see opened in the browser: the agent started using it, or a file card opened a file there. */
  onShow(listener: () => void): () => void;
  /** Move the browser into a window of its own. */
  popOut(): Promise<void>;
  /** Bring a popped-out browser back into the app's pane (closing its window). */
  dock(): Promise<void>;
}

/** Output from, or the end of, a terminal the window opened. */
export type TerminalEvent =
  | { kind: "data"; id: number; data: string }
  | { kind: "exit"; id: number; code: number | null };

/** A newer release than the one installed. */
export interface UpdateTarget {
  current: string;
  latest: string;
}

/** What is newer than what runs: this app, and the CLI; null where nothing is. */
export interface UpdateStatus {
  desktop: UpdateTarget | null;
  cli: UpdateTarget | null;
}

export interface WorkspaceSession {
  workspace: string;
  name: string;
  /**
   * Which of the window's app servers runs it. A window runs more than one
   * when a thread it left is still working.
   */
  server?: number;
}

export interface AbacusBridge {
  appInfo(): Promise<AppInfo>;
  /** Re-run CLI detection, after the person installed or updated it. */
  detectCli(): Promise<CliStatus>;
  /** `abacus update --check`, as the CLI prints it. */
  checkForUpdate(): Promise<string>;
  /** Whether newer releases of this app or the CLI are out. */
  checkUpdates(): Promise<UpdateStatus>;

  recentWorkspaces(): Promise<RecentWorkspace[]>;
  /** Every project with sessions, newest activity first; null when the CLI cannot list them. */
  listProjects(): Promise<Project[] | null>;
  /** `abacus sync status`, as the CLI prints it. */
  syncStatus(): Promise<string>;
  forgetWorkspace(path: string): Promise<RecentWorkspace[]>;
  /** Show the folder picker; null when cancelled. */
  pickWorkspace(): Promise<string | null>;
  /**
   * Start `abacus app-server` for this window in `path`. The server of the
   * thread shown until now keeps running when `keep` (it is still working);
   * otherwise it stops.
   */
  openWorkspace(path: string, keep?: boolean): Promise<WorkspaceSession>;
  /** Show a parked server's thread again, parking the shown one when `keep`. */
  activateSession(server: number, keep: boolean): Promise<WorkspaceSession>;
  /** Let a parked server go. */
  stopSession(server: number): Promise<void>;
  closeWorkspace(): Promise<void>;
  /** The workspace this window was opened for, if it was opened for one. */
  launchWorkspace(): Promise<string | null>;
  /** Open another window, optionally straight into a workspace. */
  newWindow(path?: string): Promise<void>;

  /** A JSON-RPC request to the shown app server, or `server`; rejects with its error message. */
  request<T = unknown>(method: string, params?: unknown, server?: number): Promise<T>;
  /** Answer a server request (an approval or a question) the agent is blocked on. */
  respond(id: RequestId, result: unknown, server?: number): Promise<void>;
  /** Subscribe to server messages; returns the unsubscribe function. */
  onMessage(listener: (message: ServerMessage) => void): () => void;

  /**
   * Start a shell in the open project, or with `run: "update"` run
   * `abacus update` (no project needed); resolves to the terminal's id.
   */
  openTerminal(cols: number, rows: number, run?: "update"): Promise<number>;
  writeTerminal(id: number, data: string): void;
  resizeTerminal(id: number, cols: number, rows: number): void;
  closeTerminal(id: number): void;
  /** Whether the terminal's shell is at its prompt, so a command can be typed into it. */
  terminalIdle(id: number): Promise<boolean>;
  /** Subscribe to every terminal of this window; returns the unsubscribe function. */
  onTerminal(listener: (event: TerminalEvent) => void): () => void;

  browser: BrowserBridge;
  groups: GroupsBridge;
  pins: PinsBridge;
  files: FilesBridge;
  editor: EditorBridge;
  pets?: PetsBridge;

  /** Where a dropped or picked file lives on disk; null for one with no path (pasted from a browser). */
  pathForFile(file: File): string | null;

  /**
   * The window's own colours, for what the system draws of it: the caption
   * buttons, and the first moment before the page shows. `clear` lets a
   * wallpaper show under the caption buttons.
   */
  paintWindow?(colors: { background: string; symbols: string; clear: boolean }): void;

  openExternal(url: string): Promise<void>;
  revealPath(path: string): Promise<void>;
}

declare global {
  interface Window {
    abacus?: AbacusBridge;
  }
}
