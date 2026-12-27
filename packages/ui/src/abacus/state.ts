// The shape of the window's state and its actions; the store implements it.

import type { Attachment } from "./attachments.js";
import type {
  AppInfo,
  CliStatus,
  Project,
  RecentWorkspace,
  UpdateStatus,
  WorkspaceSession,
} from "./bridge.js";
import type { CommandEntry } from "./completion.js";
import type {
  AgentLimits,
  AgentMode,
  ApprovalDecision,
  BackgroundTask,
  Item,
  ModelCardEntry,
  ModelOverrides,
  ModelOverridesDraft,
  PresetEntry,
  ProviderDraft,
  ProviderEntry,
  ReasoningEffort,
  SearchSettings,
  ThreadSummary,
  UnifiedModelEntry,
  WindowsShell,
  WritableConfigKey,
} from "./protocol.js";
import type { QueuedMessage } from "./queue.js";
import type { ThreadView } from "./thread.js";

export type Phase = "booting" | "welcome" | "connecting" | "ready" | "crashed";
export type SettingsTab = "model" | "providers" | "agent" | "search" | "general";

export interface Notice {
  id: number;
  message: string;
  tone: "info" | "warning" | "error";
}

/** A bug report or other feedback, as the Report a bug dialog writes it. */
export interface Report {
  category: "bug" | "feature" | "performance" | "general";
  message: string;
  includeDiagnostics: boolean;
}

/** A thread the window left while it worked; its app server runs on. */
export interface ParkedSession {
  workspace: WorkspaceSession;
  thread: ThreadView;
}

/** What rolling back came to. */
export type RollBack =
  /** Nothing was touched: something else changed these files since. */
  | { changed: string[] }
  /** Done; `saved` is a checkpoint of what was written over, when it was forced. */
  | { files: string[]; saved: string | null };

export interface AbacusState {
  phase: Phase;
  appInfo: AppInfo | null;
  cli: CliStatus | null;
  recent: RecentWorkspace[];
  workspace: WorkspaceSession | null;
  /** The app server of the thread the window shows. */
  server: number | null;
  /**
   * The shown thread's server stopped by itself after a quiet spell; the next
   * request, or the person coming back to the window, starts it again.
   */
  asleep: boolean;
  /** Threads left while they worked, by the app server that runs each. */
  parked: Record<number, ParkedSession>;
  /** Threads that finished a turn while the window showed another. */
  unread: Record<string, true>;
  serverVersion: string | null;
  /** What the open app server says it can do (`imageInput`, …). */
  capabilities: Record<string, boolean>;
  threads: ThreadSummary[];
  /** Every project with sessions, for the sidebar; null when the CLI cannot list them. */
  projects: Project[] | null;
  thread: ThreadView | null;
  /** Which list the sidebar shows: the chats, or projects and their threads. */
  section: "chat" | "code";
  /** The main pane: the open thread, or settings. */
  view: "chat" | "settings";
  /** Active tab inside Settings. */
  settingsTab: SettingsTab;
  /** When true, Settings → Providers opens directly into the Add provider editor. */
  settingsAddProvider: boolean;
  /** Where settings should scroll to once open. */
  settingsFocus: "updates" | "pet" | null;
  /** Whether the unified Model Switcher modal is open. */
  modelSwitcherOpen: boolean;
  /** Optional provider filter when opening the Model Switcher (null = All). */
  modelSwitcherProvider: string | null;
  /** Newer releases of this app or the CLI, once checked; null until then. */
  updates: UpdateStatus | null;
  /** No provider or model yet: the window sets one up before the first turn. */
  needsSetup: boolean;
  /** Whether a long thread left idle is compacted; an abacus setting, not the thread's. */
  idleCompaction: boolean;
  /** Whether a goal the agent calls complete is checked by another agent first (`agent.goal_audit`). */
  goalAudit: boolean;
  /** How far one turn may go; null when the app server cannot change it. */
  agentLimits: AgentLimits | null;
  /** Timers the agent may have waiting at once (0 disables timers). */
  maxTimers: number;
  /** The shell behind the bash tool, for an abacus running on Windows; null elsewhere. */
  windowsShell: WindowsShell | null;
  /** Balanced high-savings mode for upstream tokens (`agent.token_compression`). */
  tokenCompression: boolean;
  /** Allow only one non-subagent upstream request at a time (`agent.one_stream`). */
  oneStream: boolean;
  /** Local training-trace capture (`trace.enabled`). */
  traceEnabled: boolean;
  /** Whether the active workspace is trusted for project plugins/hooks/MCPs. */
  projectTrusted: boolean;
  /** Web search settings (`[search]`). */
  search: SearchSettings;
  /** Whether to show model reasoning blocks in the transcript (`ui.show_thinking`). */
  showThinking: boolean;
  /** Draft a likely next message in the empty composer (`ui.draft_replies`). */
  draftReplies: boolean;
  /** Auto-share interactive sessions through Abacus Sync (`remote.auto_share`). */
  remoteAutoShare: boolean;
  /** Unified model catalog across all configured providers (`models/list`). */
  models: UnifiedModelEntry[];
  modelsLoading: boolean;
  /** Pinned favorite models (`provider/model`). */
  favorites: string[];
  /** Most recently used models (`provider/model`), newest first. */
  recentModels: string[];
  /** Global background roles (`aux`, `review`, `subagent`, `compaction` → `provider/model`). */
  roles: Record<string, string>;
  /** Optional per-model overrides keyed by `provider/model`. */
  modelOverrides: Record<string, ModelOverrides>;
  /** Known tool-call format choices from `config/read`. */
  toolFormatChoices: string[];
  providers: ProviderEntry[];
  /** The ready-made providers to start from. */
  presets: PresetEntry[];
  /** Each provider's models, by provider id, once asked for (used in Setup). */
  catalogs: Record<string, ModelCardEntry[]>;
  notices: Notice[];
  crash: { code: number | null; tail: string } | null;
  /** The composer's draft, kept per thread so switching threads does not lose it. */
  drafts: Record<string, string>;
  /** Messages written while abacus works, per thread, oldest first. */
  queued: Record<string, QueuedMessage[]>;
  /** The queued message each thread sends once the turn Send now stopped has ended. */
  sendingNow: Record<string, number>;
  /** Images and files waiting in the composer, per thread like the draft. */
  attachments: Record<string, Attachment[]>;
  /** The `/` commands to offer: this window's, then the app server's (skills, plugins). */
  commands: CommandEntry[];
  /** Background workers of this session, newest first. */
  tasks: BackgroundTask[];
  /** The turn whose own edits the changes pane shows, by checkpoint; null for the working tree's. */
  turnChanges: string | null;

  boot(): Promise<void>;
  refreshCli(): Promise<void>;
  pickAndOpen(): Promise<void>;
  openWorkspace(path: string): Promise<void>;
  closeWorkspace(): Promise<void>;
  forgetWorkspace(path: string): Promise<void>;
  refreshProjects(): Promise<void>;
  /** Open a session, switching project first when it belongs to another. */
  openSession(path: string, threadId: string): Promise<void>;
  /** A new thread in `path`, switching project first when it is another. */
  newThreadIn(path: string): Promise<void>;
  setView(view: AbacusState["view"]): void;
  setSettingsTab(tab: SettingsTab, options?: { addProvider?: boolean }): void;
  openModelSwitcher(provider?: string | null): void;
  closeModelSwitcher(): void;
  setSection(section: AbacusState["section"]): void;
  /** Start the shown thread's server again if it went to sleep. */
  wake(): Promise<void>;
  /** Open settings at the Updates row. */
  showUpdates(): void;
  /** Open settings at the desktop pet. */
  showPetSettings(): void;
  checkUpdates(): Promise<void>;
  /** Send a report where the terminal's /feedback sends it; why it failed, or null when it went. */
  sendReport(report: Report): Promise<string | null>;
  /** Open the changes pane on one turn's own edits, by checkpoint; null for the working tree's. */
  showChanges(checkpoint: string | null): void;
  /** One turn's diff, by checkpoint, or the working tree's. */
  readDiff(checkpoint: string | null): Promise<string>;
  /** Put back what a turn edited; whether it was. For an app server without `checkpoints`. */
  undoEdits(checkpoint: string): Promise<boolean>;
  /**
   * Put files back to before the turn under `checkpoint`: everything edited
   * since, or `file` alone. Null when it could not be. Needs `checkpoints`.
   */
  rollBack(
    checkpoint: string,
    options?: { file?: string; force?: boolean },
  ): Promise<RollBack | null>;
  /** Take back a timer the agent set to wake itself, or all of them; whether any went. */
  cancelTimer(id: number | "all"): Promise<boolean>;

  newThread(): Promise<void>;
  openThread(threadId: string): Promise<void>;
  /** Continue a thread of this project (the open one by default) as a fork, and open the fork. */
  forkThread(threadId?: string): Promise<void>;
  /**
   * Go back to before one of the person's messages, `back` from the end, and
   * put it in the composer; whether it went. Needs the `rewind` capability.
   */
  rewindTo(item: Extract<Item, { type: "userMessage" }>, back: number): Promise<boolean>;
  /** The same in a new thread up to that message, leaving this one as it was; whether it went. */
  forkFrom(item: Extract<Item, { type: "userMessage" }>, back: number): Promise<boolean>;
  renameThread(name: string): Promise<void>;
  refreshThreads(): Promise<void>;

  /** A new turn, or while one runs, a message queued for when it ends. */
  send(text: string): Promise<void>;
  /** Hand a queued message to the running turn; the model reads it after its current step. */
  steerQueued(id: number): Promise<void>;
  /** Stop the running turn and send a queued message straight after. */
  sendQueuedNow(id: number): Promise<void>;
  removeQueued(id: number): void;
  /** Take a queued message back into the composer. */
  editQueued(id: number): Promise<void>;
  interrupt(): Promise<void>;
  answerApproval(id: string | number, decision: ApprovalDecision): Promise<void>;
  answerQuestion(id: string | number, selected: string[], custom?: string): Promise<void>;

  /** Switch the active session and default model (`provider/model`). */
  selectModel(model: string): Promise<void>;
  /** Pin or unpin a model; omit `favorite` to toggle. */
  toggleFavorite(model: string, favorite?: boolean): Promise<void>;
  /** Save optional per-model overrides; null fields clear back to auto/default. */
  saveModelOverrides(draft: ModelOverridesDraft): Promise<ModelOverrides | null>;
  /** Assign or clear a background role (`aux`, `review`, `subagent`, `compaction`). */
  setRole(role: string, model: string | null): Promise<void>;
  /** Add or change a provider; its id, or null when it could not be saved. */
  saveProvider(draft: ProviderDraft): Promise<string | null>;
  removeProvider(id: string): Promise<void>;
  /** A provider's models, fetched again when `refresh`; the reason when it would not list them. */
  providerModels(
    id: string,
    refresh?: boolean,
  ): Promise<{ models: ModelCardEntry[]; error: string | null }>;
  /** Fetch the unified model catalog across configured providers. */
  refreshModels(options?: { provider?: string | null; refresh?: boolean }): Promise<void>;
  /** Refresh providers, favorites, recents, roles, and model overrides from the server. */
  refreshConfig(): Promise<void>;
  /** Write any supported config key via `config/value/write`; returns whether it succeeded. */
  writeConfigValue(key: WritableConfigKey, value: unknown): Promise<boolean>;
  setMode(mode: AgentMode): Promise<void>;
  setReasoningEffort(effort: ReasoningEffort | null): Promise<void>;
  setIdleCompaction(enabled: boolean): Promise<void>;
  /** Change one of the agent's limits, for every session from the next turn on. */
  setAgentLimit(
    key: "max_steps" | "tool_output_limit" | "max_timers",
    value: number,
  ): Promise<void>;
  /** Run the bash tool's commands through cmd or PowerShell, for every session from the next turn on. */
  setWindowsShell(shell: WindowsShell): Promise<void>;
  /**
   * Run one of the terminal's commands (`/memory`, `/goal`, `/usage`, …) and
   * show what it says; `quiet` when the window shows the outcome itself.
   */
  runCommand(name: string, argument: string, quiet?: boolean): Promise<void>;
  /** Keep the composer's draft; while it changes, the app server holds idle compaction off. */
  setDraft(threadId: string, text: string): void;
  attach(files: File[]): Promise<void>;
  detach(id: string): void;
  /** Workspace files for `@` completion; empty when the app server cannot search. */
  searchFiles(query: string): Promise<string[]>;
  compact(): Promise<void>;
  stopTask(id: number): Promise<void>;
  clearTasks(): Promise<void>;
  /** A task and its transcript so far, or null when the app server no longer has it. */
  readTask(id: number): Promise<{ task: BackgroundTask; items: Item[] } | null>;
  notify(message: string, tone?: Notice["tone"]): void;
  dismissNotice(id: number): void;
}
