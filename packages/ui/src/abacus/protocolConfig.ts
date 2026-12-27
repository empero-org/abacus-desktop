// Configuration and settings protocol shapes shared between `config/read`,
// `config/value/write`, and the desktop store.

import type { AgentMode, CompactionMarks, ModelOverrides, ReasoningEffort } from "./protocol.js";

/** The shell behind abacus's bash tool on Windows; elsewhere it is always bash. */
export type WindowsShell = "cmd" | "powershell";

/** Web search backend (`[search] backend` in config.toml). */
export type SearchBackend = "auto" | "searxng" | "brave" | "firecrawl";

/** Persisted `[search]` settings. */
export interface SearchSettings {
  enabled: boolean;
  backend: SearchBackend;
  api_key_env: string | null;
  instance_url: string | null;
}

export const DEFAULT_SEARCH_SETTINGS: SearchSettings = {
  enabled: true,
  backend: "auto",
  api_key_env: null,
  instance_url: null,
};

/** Default values for config-backed store fields before `config/read` resolves. */
export const INITIAL_CONFIG_STATE = {
  idleCompaction: true,
  goalAudit: false,
  agentLimits: null as AgentLimits | null,
  maxTimers: 16,
  windowsShell: null as WindowsShell | null,
  tokenCompression: false,
  oneStream: false,
  traceEnabled: true,
  projectTrusted: false,
  search: DEFAULT_SEARCH_SETTINGS,
  showThinking: true,
  draftReplies: true,
  remoteAutoShare: true,
};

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
  goalAudit?: boolean;
  maxSteps?: number;
  toolOutputLimit?: number;
  maxTimers?: number;
  windowsShell?: WindowsShell;
  tokenCompression?: boolean;
  oneStream?: boolean;
  traceEnabled?: boolean;
  projectTrusted?: boolean;
  search?: SearchSettings;
  showThinking?: boolean;
  draftReplies?: boolean;
  remoteAutoShare?: boolean;
}

/** What `config/read` returns for model-first settings and choices. */
export interface ConfigReadResult {
  settings?: {
    models?: Record<string, ModelOverrides>;
    roles?: Record<string, string>;
    favorites?: string[];
    recent_models?: string[];
    agent?: {
      max_steps?: number;
      tool_output_limit?: number;
      max_timers?: number;
      idle_compaction?: boolean;
      goal_audit?: boolean;
      token_compression?: boolean;
      one_stream?: boolean;
      windows_shell?: WindowsShell;
    };
    search?: Partial<SearchSettings>;
    ui?: {
      show_thinking?: boolean;
      draft_replies?: boolean;
    };
    trace?: {
      enabled?: boolean;
    };
    remote?: {
      auto_share?: boolean;
    };
  };
  choices?: {
    closed?: Record<string, (string | null)[]>;
    open?: Record<string, string[]>;
  };
  model?: string;
  favorites?: string[];
  recentModels?: string[];
  roles?: Record<string, string>;
  projectTrusted?: boolean;
  reasoningEffort?: ReasoningEffort | null;
  contextWindow?: number | null;
}

export type WritableConfigKey =
  | "model"
  | "reasoning_effort"
  | "mode"
  | "idle_compaction"
  | "goal_audit"
  | "max_steps"
  | "tool_output_limit"
  | "max_timers"
  | "windows_shell"
  | "token_compression"
  | "one_stream"
  | "trace_enabled"
  | "project_trust"
  | "search_enabled"
  | "search_backend"
  | "search_instance_url"
  | "search_api_key_env"
  | "show_thinking"
  | "draft_replies"
  | "remote_auto_share";

/** The agent's limits, as `max_steps` and `tool_output_limit` set them. */
export interface AgentLimits {
  maxSteps: number;
  toolOutputLimit: number;
}
