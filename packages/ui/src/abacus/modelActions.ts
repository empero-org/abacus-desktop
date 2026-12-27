// The window's model-first actions: switch active model, pin/unpin favorites,
// save per-model overrides, assign background roles, and manage providers.

import type { AbacusBridge } from "./bridge.js";
import { splitRef } from "./models.js";
import type {
  ConfigValueResult,
  ModelCardEntry,
  ModelOverrides,
  ProviderEntry,
} from "./protocol.js";
import type { AbacusState } from "./state.js";

type Get = () => AbacusState;
type Set = (partial: Partial<AbacusState>) => void;

interface Helpers {
  guard(work: () => Promise<void>): Promise<void>;
  attempt<T>(work: () => Promise<T>): Promise<T | null>;
  applyConfig(result: ConfigValueResult): void;
  refreshConfig(): Promise<void>;
  refreshModels(options?: { provider?: string | null; refresh?: boolean }): Promise<void>;
  errorMessage(error: unknown): string;
}

type ModelActions = Pick<
  AbacusState,
  | "setSettingsTab"
  | "openModelSwitcher"
  | "closeModelSwitcher"
  | "selectModel"
  | "toggleFavorite"
  | "saveModelOverrides"
  | "setRole"
  | "saveProvider"
  | "removeProvider"
  | "providerModels"
>;

/** Extract agent limits when the server reports both. */
export function limitsOf(result: { maxSteps?: number; toolOutputLimit?: number }) {
  return result.maxSteps !== undefined && result.toolOutputLimit !== undefined
    ? { maxSteps: result.maxSteps, toolOutputLimit: result.toolOutputLimit }
    : null;
}

/** Fold a `ConfigValueResult` into the store's config and active thread state. */
export function applyConfigState(get: Get, set: Set, result: ConfigValueResult) {
  const patch: Partial<AbacusState> = {};
  if (result.needsSetup !== undefined) patch.needsSetup = result.needsSetup;
  if (result.idleCompaction !== undefined) patch.idleCompaction = result.idleCompaction;
  if (result.goalAudit !== undefined) patch.goalAudit = result.goalAudit;
  const limits = limitsOf(result);
  if (limits) patch.agentLimits = limits;
  if (result.maxTimers !== undefined) patch.maxTimers = result.maxTimers;
  if (result.windowsShell !== undefined && get().capabilities.windowsShell)
    patch.windowsShell = result.windowsShell;
  if (result.tokenCompression !== undefined) patch.tokenCompression = result.tokenCompression;
  if (result.oneStream !== undefined) patch.oneStream = result.oneStream;
  if (result.traceEnabled !== undefined) patch.traceEnabled = result.traceEnabled;
  if (result.projectTrusted !== undefined) patch.projectTrusted = result.projectTrusted;
  if (result.search !== undefined) patch.search = result.search;
  if (result.showThinking !== undefined) patch.showThinking = result.showThinking;
  if (result.draftReplies !== undefined) patch.draftReplies = result.draftReplies;
  if (result.remoteAutoShare !== undefined) patch.remoteAutoShare = result.remoteAutoShare;
  if (result.favorites !== undefined) patch.favorites = result.favorites;
  if (result.recentModels !== undefined) patch.recentModels = result.recentModels;
  if (result.roles !== undefined) patch.roles = result.roles;
  const thread = get().thread;
  const model = result.model || result.profile || thread?.model || "";
  if (thread) {
    patch.thread = {
      ...thread,
      model,
      mode: result.mode,
      reasoningEffort: result.reasoningEffort,
      contextWindow: result.contextWindow ?? thread.contextWindow,
      compaction: result.compaction ?? thread.compaction,
    };
  }
  if (Object.keys(patch).length > 0) set(patch);
}

export function syncModelCatalogState(
  get: Get,
  set: Set,
  active: string,
  favorites?: string[],
  recentModels?: string[],
) {
  if (!active) return;
  const activeProvider = splitRef(active).provider;
  const favSet = new Set(favorites ?? get().favorites);
  const recentSet = new Set(recentModels ?? get().recentModels);
  set({
    models: get().models.map((entry) => ({
      ...entry,
      active: entry.id === active,
      favorite: favSet.has(entry.id),
      recent: recentSet.has(entry.id),
    })),
    providers: get().providers.map((provider) => ({
      ...provider,
      active: provider.id === activeProvider,
    })),
  });
}

export function modelActions(
  bridge: AbacusBridge,
  get: Get,
  set: Set,
  { guard, attempt, applyConfig, refreshConfig, refreshModels, errorMessage }: Helpers,
): ModelActions {
  return {
    setSettingsTab(tab, options) {
      set({
        view: "settings",
        settingsTab: tab,
        settingsFocus: null,
        settingsAddProvider: Boolean(options?.addProvider),
      });
    },

    openModelSwitcher(provider = null) {
      set({ modelSwitcherOpen: true, modelSwitcherProvider: provider });
      if (get().models.length === 0 && !get().modelsLoading && get().phase === "ready") {
        void refreshModels();
      }
    },

    closeModelSwitcher() {
      set({ modelSwitcherOpen: false });
    },

    selectModel: (model) =>
      guard(async () => {
        const state = await bridge.request<ConfigValueResult>("model/select", { model });
        applyConfig(state);
        syncModelCatalogState(get, set, state.model, state.favorites, state.recentModels);
      }),

    toggleFavorite: (model, favorite) =>
      guard(async () => {
        const params = favorite === undefined ? { model } : { model, favorite };
        const result = await bridge.request<{
          model: string;
          favorite: boolean;
          favorites: string[];
        }>("model/favorite", params);
        const favSet = new Set(result.favorites);
        set({
          favorites: result.favorites,
          models: get().models.map((entry) => ({
            ...entry,
            favorite: favSet.has(entry.id),
          })),
        });
      }),

    saveModelOverrides: (draft) =>
      attempt(async () => {
        const result = await bridge.request<{
          model: string;
          overrides: ModelOverrides | null;
          state: ConfigValueResult;
        }>("model/overrides/save", draft);
        const nextOverrides = { ...get().modelOverrides };
        if (result.overrides) nextOverrides[result.model] = result.overrides;
        else delete nextOverrides[result.model];
        set({
          modelOverrides: nextOverrides,
          models: get().models.map((entry) =>
            entry.id === result.model ? { ...entry, overrides: result.overrides } : entry,
          ),
        });
        applyConfig(result.state);
        return result.overrides ?? {};
      }),

    setRole: (role, model) =>
      guard(async () => {
        const result = await bridge.request<{
          roles: Record<string, string>;
          state: ConfigValueResult;
        }>("roles/set", { role, model: model?.trim() || null });
        set({ roles: result.roles });
        applyConfig(result.state);
      }),

    saveProvider: (draft) =>
      attempt(async () => {
        const { id } = await bridge.request<{ id: string; provider: ProviderEntry }>(
          "provider/save",
          draft,
        );
        const { [id]: _stale, ...catalogs } = get().catalogs;
        set({ catalogs });
        await refreshConfig();
        void refreshModels({ refresh: false });
        return id;
      }),

    removeProvider: (id) =>
      guard(async () => {
        const result = await bridge.request<{
          removedModels?: number;
          providers: ProviderEntry[];
          state?: ConfigValueResult;
        }>("provider/remove", { id });
        const { [id]: _gone, ...catalogs } = get().catalogs;
        set({
          providers: result.providers,
          catalogs,
          models: get().models.filter((entry) => entry.provider !== id),
        });
        if (result.state) applyConfig(result.state);
        await refreshConfig();
      }),

    async providerModels(id, refresh = false) {
      try {
        const { models } = await bridge.request<{ models: ModelCardEntry[] }>("provider/models", {
          id,
          refresh,
        });
        set({
          catalogs: { ...get().catalogs, [id]: models },
          providers: get().providers.map((provider) =>
            provider.id === id ? { ...provider, modelCount: models.length } : provider,
          ),
        });
        return { models, error: null };
      } catch (error) {
        return { models: get().catalogs[id] ?? [], error: errorMessage(error) };
      }
    },
  };
}
