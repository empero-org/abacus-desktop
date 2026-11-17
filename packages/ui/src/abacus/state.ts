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
  PresetEntry,
  ProfileDraft,
  ProfileEntry,
  ProviderDraft,
  ProviderEntry,
  ReasoningEffort,
  ThreadSummary,
  WindowsShell,
} from "./protocol.js";
import type { QueuedMessage } from "./queue.js";
import type { ThreadView } from "./thread.js";

export type Phase = "booting" | "welcome" | "connecting" | "ready" | "crashed";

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
  /** Where settings should scroll to once open. */
  settingsFocus: "updates" | null;
  /** Newer releases of this app or the CLI, once checked; null until then. */
  updates: UpdateStatus | null;
  /** No provider or profile yet: the window sets one up before the first turn. */
  needsSetup: boolean;
  /** Whether a long thread left idle is compacted; an abacus setting, not the thread's. */
  idleCompaction: boolean;
  /** How far one turn may go; null when the app server cannot change it. */
  agentLimits: AgentLimits | null;
  /** The shell behind the bash tool, for an abacus running on Windows; null elsewhere. */
  windowsShell: WindowsShell | null;
  profiles: ProfileEntry[];
  providers: ProviderEntry[];
  /** The ready-made providers to start from. */
  presets: PresetEntry[];
  /** Each provider's models, by provider id, once asked for. */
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
  setSection(section: AbacusState["section"]): void;
  /** Start the shown thread's server again if it went to sleep. */
  wake(): Promise<void>;
  /** Open settings at the Updates row. */
  showUpdates(): void;
  checkUpdates(): Promise<void>;
  /** Send a report where the terminal's /feedback sends it; why it failed, or null when it went. */
  sendReport(report: Report): Promise<string | null>;
  /** Open the changes pane on one turn's own edits, by checkpoint; null for the working tree's. */
  showChanges(checkpoint: string | null): void;
  /** One turn's diff, by checkpoint, or the working tree's. */
  readDiff(checkpoint: string | null): Promise<string>;
  /** Put back what a turn edited; whether it was. */
  undoEdits(checkpoint: string): Promise<boolean>;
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

  /** Run another profile, from this session on and as the default. */
  selectProfile(name: string): Promise<void>;
  /** Add or change a profile; its name, or null when it could not be saved. */
  saveProfile(draft: ProfileDraft): Promise<string | null>;
  removeProfile(name: string): Promise<void>;
  /** Add or change a provider; its id, or null when it could not be saved. */
  saveProvider(draft: ProviderDraft): Promise<string | null>;
  removeProvider(id: string): Promise<void>;
  /** A provider's models, fetched again when `refresh`; the reason when it would not list them. */
  providerModels(
    id: string,
    refresh?: boolean,
  ): Promise<{ models: ModelCardEntry[]; error: string | null }>;
  refreshProfiles(): Promise<void>;
  setMode(mode: AgentMode): Promise<void>;
  setReasoningEffort(effort: ReasoningEffort | null): Promise<void>;
  setIdleCompaction(enabled: boolean): Promise<void>;
  /** Change one of the agent's limits, for every session from the next turn on. */
  setAgentLimit(key: "max_steps" | "tool_output_limit", value: number): Promise<void>;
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
