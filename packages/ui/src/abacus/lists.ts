// The lists the window reads from the app server: config/providers, unified
// model catalog, presets, commands and background tasks. Each falls back
// gracefully if an older CLI lacks a method.

import type { AbacusBridge } from "./bridge.js";
import { mergeCommands, type CommandEntry } from "./completion.js";
import { DEFAULT_TOOL_FORMATS } from "./models.js";
import type {
  BackgroundTask,
  ConfigReadResult,
  ModelOverrides,
  ModelsListResult,
  PresetEntry,
  ProviderEntry,
} from "./protocol.js";
import type { AbacusState } from "./state.js";

type Get = () => AbacusState;
type Set = (partial: Partial<AbacusState>) => void;

export function serverLists(bridge: AbacusBridge, get: Get, set: Set) {
  return {
    async refreshConfig() {
      const [configResult, providersResult] = await Promise.allSettled([
        bridge.request<ConfigReadResult>("config/read"),
        get().capabilities.providers
          ? bridge.request<{ providers: ProviderEntry[] }>("providers/list")
          : Promise.resolve({ providers: [] as ProviderEntry[] }),
      ]);

      const patch: Partial<AbacusState> = {};
      if (providersResult.status === "fulfilled") {
        patch.providers = providersResult.value.providers;
      }
      if (configResult.status === "fulfilled") {
        const cfg = configResult.value;
        if (cfg.favorites) patch.favorites = cfg.favorites;
        else if (cfg.settings?.favorites) patch.favorites = cfg.settings.favorites;
        if (cfg.recentModels) patch.recentModels = cfg.recentModels;
        else if (cfg.settings?.recent_models) patch.recentModels = cfg.settings.recent_models;
        if (cfg.roles) patch.roles = cfg.roles;
        else if (cfg.settings?.roles) patch.roles = cfg.settings.roles;
        if (cfg.settings?.models) patch.modelOverrides = cfg.settings.models;
        if (cfg.projectTrusted !== undefined) patch.projectTrusted = cfg.projectTrusted;
        const agent = cfg.settings?.agent;
        if (agent) {
          if (agent.idle_compaction !== undefined) patch.idleCompaction = agent.idle_compaction;
          if (agent.goal_audit !== undefined) patch.goalAudit = agent.goal_audit;
          if (agent.max_steps !== undefined && agent.tool_output_limit !== undefined) {
            patch.agentLimits = {
              maxSteps: agent.max_steps,
              toolOutputLimit: agent.tool_output_limit,
            };
          }
          if (agent.max_timers !== undefined) patch.maxTimers = agent.max_timers;
          if (agent.token_compression !== undefined)
            patch.tokenCompression = agent.token_compression;
          if (agent.one_stream !== undefined) patch.oneStream = agent.one_stream;
          if (agent.windows_shell !== undefined && get().capabilities.windowsShell) {
            patch.windowsShell = agent.windows_shell;
          }
        }
        const search = cfg.settings?.search;
        if (search) {
          const prev = get().search;
          patch.search = {
            enabled: search.enabled ?? prev.enabled,
            backend: search.backend ?? prev.backend,
            api_key_env: search.api_key_env ?? null,
            instance_url: search.instance_url ?? null,
          };
        }
        const ui = cfg.settings?.ui;
        if (ui) {
          if (ui.show_thinking !== undefined) patch.showThinking = ui.show_thinking;
          if (ui.draft_replies !== undefined) patch.draftReplies = ui.draft_replies;
        }
        if (cfg.settings?.trace?.enabled !== undefined) {
          patch.traceEnabled = cfg.settings.trace.enabled;
        }
        if (cfg.settings?.remote?.auto_share !== undefined) {
          patch.remoteAutoShare = cfg.settings.remote.auto_share;
        }
        const closed = cfg.choices?.closed?.["profiles.*.tool_format"];
        if (Array.isArray(closed)) {
          const formats = closed.filter((v): v is string => typeof v === "string" && v.length > 0);
          if (formats.length > 0) patch.toolFormatChoices = formats;
        }
      }
      if (Object.keys(patch).length > 0) set(patch);
    },

    async refreshModels(options?: { provider?: string | null; refresh?: boolean }) {
      const provider = options?.provider ?? null;
      const refresh = Boolean(options?.refresh);
      set({ modelsLoading: true });
      try {
        const result = await bridge.request<ModelsListResult>("models/list", {
          provider,
          refresh,
        });
        const mergedOverrides: Record<string, ModelOverrides> = { ...get().modelOverrides };
        for (const entry of result.models) {
          if (entry.overrides) mergedOverrides[entry.id] = entry.overrides;
        }
        // If scoped to a single provider, merge into existing catalog; otherwise replace.
        const nextModels = provider
          ? [...get().models.filter((entry) => entry.provider !== provider), ...result.models]
          : result.models;

        // Update provider model counts from the fresh unified catalog.
        const counts = new Map<string, number>();
        for (const entry of nextModels) {
          counts.set(entry.provider, (counts.get(entry.provider) ?? 0) + 1);
        }
        const providers = get().providers.map((p) =>
          counts.has(p.id) ? { ...p, modelCount: counts.get(p.id)! } : p,
        );

        set({
          models: nextModels,
          modelsLoading: false,
          favorites: result.favorites ?? get().favorites,
          recentModels: result.recent ?? get().recentModels,
          roles: result.roles ?? get().roles,
          modelOverrides: mergedOverrides,
          providers,
        });
      } catch {
        set({ modelsLoading: false });
      }
    },

    async refreshPresets() {
      if (!get().capabilities.providers) return set({ presets: [] });
      try {
        const { presets } = await bridge.request<{ presets: PresetEntry[] }>("presets/list");
        set({ presets });
      } catch {
        set({ presets: [] });
      }
    },

    async refreshCommands() {
      if (!get().capabilities.commands) return set({ commands: mergeCommands([]) });
      try {
        const { commands } = await bridge.request<{ commands: CommandEntry[] }>("commands/list");
        set({ commands: mergeCommands(commands) });
      } catch {
        set({ commands: mergeCommands([]) });
      }
    },

    async refreshTasks() {
      if (!get().capabilities.tasks) return set({ tasks: [] });
      try {
        const { tasks } = await bridge.request<{ tasks: BackgroundTask[] }>("tasks/list");
        set({ tasks });
      } catch {
        set({ tasks: [] });
      }
    },
  };
}

export { DEFAULT_TOOL_FORMATS };
