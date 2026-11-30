// The `abacus app-server` vocabulary, as the window sees it.
//
// The CLI is the source of truth for these shapes (src/app_server.rs in the
// abacus repo). Unknown fields are ignored and unknown methods are dropped,
// so a newer CLI never breaks an older window; it only goes unrendered.

import type { SessionLive } from "./bridge.js";

export const PROTOCOL_VERSION = 1;

/** AUTO reviews risky actions before they run; YOLO runs everything. */
export type AgentMode = "auto" | "yolo";
export type ReasoningEffort = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface TokenUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  uncachedInput: number;
  cacheRate: number | null;
  total: number;
}

export interface ThreadSummary {
  threadId: string;
  name: string;
  model: string;
  itemCount: number;
  updatedAt: string;
  /** The thread this one was forked from (CLI 0.7.1 and later). */
  forkedFrom?: string | null;
  /** Open in an abacus right now, this window included. */
  live?: SessionLive | null;
}

/** Who sent a message that did not come from the person: another session, or an agent of this one. */
export interface MessageSender {
  title: string;
  session?: string | null;
  /** A subagent sent it, or `main` in a subagent's transcript (CLI 0.7.2 and later). */
  agent?: boolean;
}

export type ToolItemType = "commandExecution" | "fileChange" | "functionCall";
/** `declined`: the call did not run; the safety review or the person stopped it. */
export type ToolStatus = "awaitingApproval" | "inProgress" | "completed" | "aborted" | "declined";

export type Item =
  | {
      id: string;
      type: "userMessage";
      text: string;
      images?: string[] | null;
      files?: string[];
      /** Set when another session's agent or a subagent wrote it, not the person. */
      from?: MessageSender | null;
      /** Background subagents' report; `from.title` names them (CLI 0.7.2 and later). */
      report?: boolean;
      /** An unfinished goal started this turn by itself; nobody wrote it (CLI 0.7.6 and later). */
      goal?: boolean;
      /**
       * A timer the agent set came due and woke it: `text` is its note, `from.title`
       * names the timer, `after` is how long it ran (CLI 0.7.9 and later).
       */
      timer?: boolean;
      after?: string;
      /** Not from the server: when the window saw it arrive, in ms; unknown in a reopened thread. */
      at?: number;
    }
  | { id: string; type: "agentMessage"; text: string }
  | { id: string; type: "reasoning"; text: string }
  /** Not from the server's items: the thread was compacted while idle (`thread/compacted`). */
  | { id: string; type: "contextCompaction"; savedTokens: number }
  /**
   * Where a reopened thread's history was compacted (CLI 0.7.1 and later): how
   * much was folded away there, and whether the summary stands in for it.
   */
  | { id: string; type: "contextCompaction"; messages: number; tokens: number; summarised: boolean }
  /** Not from the server's items: what one of the terminal's commands (`/memory`, `/usage`, …) said. */
  | { id: string; type: "commandOutput"; command: string; text: string }
  /**
   * What a turn's file tools changed, where it ended (CLI 0.7.7 and later).
   * `checkpoint` reads the turn's own diff and undoes it.
   */
  | { id: string; type: "fileEdits"; checkpoint: string; files: FileEdit[]; undone?: boolean }
  | {
      id: string;
      type: ToolItemType;
      name: string;
      command?: string;
      status: ToolStatus;
      output?: string;
      /** What the call is for, in the agent's words: "Running the unit tests" (CLI 0.7.2 and later). */
      description?: string;
      /** What a `send_message` call said (CLI 0.7.2 and later). */
      message?: string;
    };

export interface ThreadSnapshot {
  threadId: string;
  name: string;
  /** `provider/model`. */
  model: string;
  /** Legacy alias for `model` on older CLI builds. */
  profile?: string;
  mode: AgentMode;
  reasoningEffort: ReasoningEffort | null;
  workspace: string;
  contextWindow: number | null;
  /** How full the context is (CLI 0.7.1 and later). */
  contextTokens?: number;
  /** Where compaction steps in (CLI 0.7.7 and later). */
  compaction?: CompactionMarks;
  tokensUsed: number;
  usage: TokenUsage;
  /** The persistent goal `/goal` set, or null (CLI 0.7.5 and later). */
  goal?: Goal | null;
  /** The agent's own task list for the work at hand (CLI 0.7.5 and later). */
  taskList?: TaskEntry[];
  /** The timers the agent set to wake itself, soonest first (CLI 0.7.9 and later). */
  timers?: PendingTimer[];
  items: Item[];
  /** The message `thread/rewind` or a `thread/fork` with `back` went back to, to edit and send again. */
  draft?: MessageDraft;
}

/** One of the person's messages as the composer takes it back (CLI 0.7.8 and later). */
export interface MessageDraft {
  text: string;
  /** Data URLs. */
  images: string[];
  /** Each attached file with what it held. */
  files: { name: string; text: string }[];
}

/** A wake-up the agent set with its timer tool, waiting to fire. */
export interface PendingTimer {
  id: number;
  /** What the agent will do when it fires, in its words. */
  note: string;
  /** When it fires, in Unix milliseconds. */
  dueAtMs: number;
}

/** One step of the agent's task list. */
export interface TaskEntry {
  text: string;
  done: boolean;
}

export type GoalStatus = "active" | "paused" | "complete" | "cancelled";

/** What the thread works toward across turns, until the model or the person says it is done. */
export interface Goal {
  objective: string;
  status: GoalStatus;
  /** Turns run toward it. */
  iterations: number;
  /** The model's latest word on it. */
  note: string | null;
}

export interface InitializeResult {
  protocolVersion: number;
  serverInfo: { name: string; version: string };
  workspace: string;
  /** No provider yet: the window sets one up before the first turn. */
  needsSetup?: boolean;
  capabilities: Record<string, boolean>;
  /** Whether a long thread left idle is compacted (capability `idleCompaction`). */
  idleCompaction?: boolean;
  /** Model round trips one turn may take (capability `agentLimits`). */
  maxSteps?: number;
  /** Characters of tool output kept before truncation (capability `agentLimits`). */
  toolOutputLimit?: number;
  /** What the bash tool runs commands through on Windows (capability `windowsShell`). */
  windowsShell?: WindowsShell;
  thread: ThreadSnapshot;
}

/** The shell behind abacus's bash tool on Windows; elsewhere it is always bash. */
export type WindowsShell = "cmd" | "powershell";

/** What fills the context, by kind (`thread/context/read`, CLI 0.7.7 and later). */
export interface ContextUse {
  /** The meter's figure; the parts add up to it. */
  used: number;
  window: number | null;
  /** Where compaction summarises: past it, the next request is summarised first. */
  compactsAt: number;
  /** Nothing reported by the provider yet: the figures are estimates from the text. */
  estimated: boolean;
  parts: ContextPart[];
}

export interface ContextPart {
  key: string;
  label: string;
  tokens: number;
  /** How many tools of this kind are offered. */
  count?: number;
}

/** What a turn did to one file. */
export interface FileEdit {
  path: string;
  status: "added" | "modified" | "deleted";
  added: number;
  removed: number;
  /** Not text, or too large to compare: no line counts. */
  binary?: boolean;
}

export interface ChangedFile {
  path: string;
  added: number | null;
  removed: number | null;
  binary: boolean;
}

/** What the session runs, as `config/value/write` and the profile methods answer. */
/**
 * Where compaction steps in, in tokens of context: past `trim` old tool output
 * is trimmed, past `idle` a thread left alone is summarised (null when that is
 * off), and past `summary` the history is summarised before the next request.
 */
export interface CompactionMarks {
  trim: number;
  idle: number | null;
  summary: number;
}

/** What the session runs, as `config/value/write` and the model methods answer. */
export interface ConfigValueResult {
  model: string;
  /** Legacy alias for `model`. */
  profile?: string;
  favorites?: string[];
  recentModels?: string[];
  roles?: Record<string, string>;
  mode: AgentMode;
  reasoningEffort: ReasoningEffort | null;
  contextWindow?: number | null;
  compaction?: CompactionMarks;
  needsSetup?: boolean;
  idleCompaction?: boolean;
  maxSteps?: number;
  toolOutputLimit?: number;
  windowsShell?: WindowsShell;
}

/** What `config/read` returns for model-first settings and choices. */
export interface ConfigReadResult {
  settings?: {
    models?: Record<string, ModelOverrides>;
    roles?: Record<string, string>;
    favorites?: string[];
    recent_models?: string[];
  };
  choices?: {
    closed?: Record<string, (string | null)[]>;
    open?: Record<string, string[]>;
  };
  model?: string;
  favorites?: string[];
  recentModels?: string[];
  roles?: Record<string, string>;
  reasoningEffort?: ReasoningEffort | null;
  contextWindow?: number | null;
}

export type WritableConfigKey =
  | "model"
  | "reasoning_effort"
  | "mode"
  | "idle_compaction"
  | "max_steps"
  | "tool_output_limit"
  | "windows_shell";

/** The agent's limits, as `max_steps` and `tool_output_limit` set them. */
export interface AgentLimits {
  maxSteps: number;
  toolOutputLimit: number;
}

/** What `command/run` answers: what to show, and the turn `/goal` started. */
export interface CommandResult {
  text: string;
  turnId?: string | null;
}

export type Protocol = "chat-completions" | "responses" | "anthropic";

/** Optional per-model overrides stored under `[models."provider/model"]` in config.toml. */
export interface ModelOverrides {
  context_window?: number | null;
  max_output_tokens?: number | null;
  reasoning_effort?: ReasoningEffort | null;
  tool_format?: string | null;
  upstreams?: string[];
  allow_fallbacks?: boolean;
}

/** What `model/overrides/save` accepts; null clears an override back to auto/default. */
export interface ModelOverridesDraft {
  model: string;
  contextWindow?: number | string | null;
  maxOutputTokens?: number | string | null;
  reasoningEffort?: ReasoningEffort | "auto" | null;
  toolFormat?: string | null;
  upstreams?: string[] | string;
  allowFallbacks?: boolean;
}

/** A model in the unified `models/list` catalog across all configured providers. */
export interface UnifiedModelEntry {
  /** `provider/model`. */
  id: string;
  provider: string;
  providerName: string;
  model: string;
  name: string | null;
  description?: string | null;
  contextLength: number | null;
  maxOutputTokens: number | null;
  inputCost: number | null;
  outputCost: number | null;
  reasoning: boolean;
  vision: boolean;
  active: boolean;
  favorite: boolean;
  recent: boolean;
  overrides?: ModelOverrides | null;
}

/** What `models/list` returns. */
export interface ModelsListResult {
  models: UnifiedModelEntry[];
  active: string;
  favorites: string[];
  recent: string[];
  effort: ReasoningEffort | null;
  roles: Record<string, string>;
}

/** A provider: an API connection and where its key comes from. */
export interface ProviderEntry {
  id: string;
  name: string;
  baseUrl: string;
  protocol: Protocol;
  apiKeyEnv: string | null;
  /** Where the key comes from, in words — never the key. */
  key: string;
  keyMissing: boolean;
  hasStoredKey: boolean;
  authHeader: string | null;
  authFormat: string | null;
  tokenCommand: string;
  headers: Record<string, string>;
  /** JSON merged over every request body. */
  body: string;
  remove: string[];
  systemPrefix: string | null;
  requestUrl: string | null;
  modelsUrl: string | null;
  models: string[];
  local: boolean;
  active?: boolean;
  modelCount: number | null;
}

/** A ready-made provider to start from. */
export interface PresetEntry {
  id: string;
  name: string;
  baseUrl: string;
  protocol: Protocol;
  keyVariable: string | null;
  keyFound: boolean;
  local: boolean;
  hint: string;
}

/** A model a provider serves (from `provider/models`). `id` is `provider/model`. */
export interface ModelCardEntry {
  id: string;
  model: string;
  name: string | null;
  contextLength: number | null;
  maxOutputTokens: number | null;
  inputCost: number | null;
  outputCost: number | null;
  vision: boolean;
  reasoning: boolean;
}

/** What `provider/save` takes; fields left out stay as they are. */
export interface ProviderDraft {
  id?: string;
  preset?: string;
  name?: string;
  baseUrl?: string;
  protocol?: Protocol;
  apiKey?: string;
  apiKeyEnv?: string;
  authHeader?: string;
  authFormat?: string;
  tokenCommand?: string;
  headers?: string;
  body?: string;
  remove?: string;
  systemPrefix?: string;
  requestUrl?: string;
  modelsUrl?: string;
  models?: string;
}

/** A background worker (a subagent the agent started), as `tasks/list` reports it. */
export interface BackgroundTask {
  id: number;
  name: string;
  /** general, explore, or resumed for a worker continued by message. */
  role: string;
  model: string;
  prompt: string;
  state: "running" | "done" | "failed" | "stopped";
  /** The latest thing it did or said, one line. */
  activity: string;
  /** The tool it is in right now. */
  tool: string | null;
  toolUses: number;
  tokens: number;
  startedAt: string;
  finishedAt: string | null;
}

// ---- server -> client notifications -------------------------------------

export interface Notifications {
  "thread/started": { threadId: string };
  "thread/name/updated": { threadId: string; name: string };
  "thread/mode/updated": { threadId: string; mode: AgentMode; reason?: string };
  /** The goal was set, changed, worked on or cleared (capability `goal`). */
  "thread/goal/updated": { threadId: string; goal: Goal | null };
  /** The agent added to its task list or checked a step off (capability `taskList`). */
  "thread/taskList/updated": { threadId: string; tasks: TaskEntry[] };
  /** The agent set a timer, one came due, or one was cancelled (capability `timers`). */
  "thread/timers/updated": { threadId: string; timers: PendingTimer[] };
  "thread/model/updated": ConfigValueResult;
  "thread/profile/updated": ConfigValueResult;
  "thread/tokenUsage/updated": {
    threadId: string;
    tokensUsed: number;
    contextTokens?: number;
    contextWindow: number | null;
    compaction?: CompactionMarks;
    usage: TokenUsage;
  };
  "turn/started": { threadId: string; turnId: string };
  /** A steering message reached the model; `text` is what `turn/start` answered with. */
  "turn/steer/delivered": { threadId: string; text: string };
  /** `continues`: a steer this turn did not reach, or an unfinished goal, starts the next one at once. */
  "turn/completed": {
    threadId: string;
    turnId: string;
    status: string;
    name?: string;
    continues?: boolean;
  };
  "turn/diff/updated": { threadId: string; turnId: string; files: ChangedFile[] };
  /** A turn's edits were put back (`turn/undo`). */
  "turn/undone": { threadId: string; checkpoint: string; files: string[] };
  /** The thread was summarised while nobody was using it, saving about `savedTokens` a request. */
  "thread/compacted": { threadId: string; reason: "idle"; savedTokens: number };
  "item/started": { threadId: string; turnId: string; startedAtMs: number; item: Item };
  "item/completed": { threadId: string; turnId: string; completedAtMs: number; item: Item };
  "item/agentMessage/delta": { threadId: string; turnId: string; itemId: string; delta: string };
  "item/reasoning/textDelta": { threadId: string; turnId: string; itemId: string; delta: string };
  warning: { message: string };
  "tasks/updated": { tasks: BackgroundTask[] };
}

export type NotificationMethod = keyof Notifications;

// ---- server -> client requests (the agent is blocked on a person) -------

/** Only asked when AUTO's safety review could not decide. */
export type ApprovalDecision = "accept" | "decline" | "cancel";

export interface ApprovalRequestParams {
  threadId: string;
  turnId: string;
  itemId: string;
  startedAtMs: number;
  tool: string;
  /** One line: the command, or the file a change is to. */
  command: string;
  cwd: string;
  /** Why the person is asked. */
  reason?: string;
  /** The operation in full: `$ command`, or the change as a diff. */
  details?: string;
  /** What the call is for, in the agent's words (CLI 0.7.2 and later). */
  description?: string | null;
  availableDecisions: ApprovalDecision[];
}

export interface UserInputRequestParams {
  threadId: string;
  turnId: string;
  header?: string;
  question: string;
  options: string[];
  multiSelect: boolean;
}

export type ServerRequest =
  | { kind: "approval"; id: string | number; method: string; params: ApprovalRequestParams }
  | { kind: "question"; id: string | number; method: string; params: UserInputRequestParams };

export const APPROVAL_METHODS = new Set([
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
]);
export const QUESTION_METHOD = "tool/requestUserInput";

/** Classify a server request, or null for one this window does not know how to answer. */
export function classifyRequest(
  id: string | number,
  method: string,
  params: unknown,
): ServerRequest | null {
  if (APPROVAL_METHODS.has(method))
    return { kind: "approval", id, method, params: params as ApprovalRequestParams };
  if (method === QUESTION_METHOD)
    return { kind: "question", id, method, params: params as UserInputRequestParams };
  return null;
}
