import { describe, expect, it, vi } from "vitest";
import type { AbacusBridge } from "./bridge.js";
import { modelActions } from "./modelActions.js";
import type { AbacusState } from "./state.js";

describe("modelActions", () => {
  it("calls model/select, model/favorite, model/overrides/save, and roles/set with matching payloads", async () => {
    const calls: { method: string; params: unknown }[] = [];
    const bridge = {
      request: vi.fn(async (method: string, params?: unknown) => {
        calls.push({ method, params });
        switch (method) {
          case "model/select":
            return {
              model: "openrouter/anthropic/claude-opus-4",
              favorites: ["openrouter/anthropic/claude-opus-4"],
              recentModels: ["openrouter/anthropic/claude-opus-4"],
              roles: { aux: "ollama/qwen3-coder" },
              mode: "auto",
              reasoningEffort: "high",
            };
          case "model/favorite":
            return {
              model: "openrouter/anthropic/claude-opus-4",
              favorite: true,
              favorites: ["openrouter/anthropic/claude-opus-4"],
            };
          case "model/overrides/save":
            return {
              model: "openrouter/anthropic/claude-opus-4",
              overrides: { context_window: 200_000, allow_fallbacks: false },
              state: {
                model: "openrouter/anthropic/claude-opus-4",
                mode: "auto",
                reasoningEffort: "high",
              },
            };
          case "roles/set":
            return {
              roles: { review: "ollama/qwen3-coder" },
              state: {
                model: "openrouter/anthropic/claude-opus-4",
                mode: "auto",
                reasoningEffort: "high",
              },
            };
          default:
            return {};
        }
      }),
    } as unknown as AbacusBridge;

    let state = {
      models: [
        {
          id: "openrouter/anthropic/claude-opus-4",
          provider: "openrouter",
          providerName: "OpenRouter",
          model: "anthropic/claude-opus-4",
          name: "Claude Opus 4",
          contextLength: 200_000,
          maxOutputTokens: 32_000,
          inputCost: 15,
          outputCost: 75,
          reasoning: true,
          vision: true,
          active: false,
          favorite: false,
          recent: false,
        },
      ],
      providers: [{ id: "openrouter", active: false }],
      favorites: [],
      recentModels: [],
      roles: {},
      modelOverrides: {},
      catalogs: {},
    } as unknown as AbacusState;

    const get = () => state;
    const set = (patch: Partial<AbacusState>) => {
      state = { ...state, ...patch };
    };
    const applyConfig = vi.fn();
    const actions = modelActions(bridge, get, set, {
      guard: async (work) => await work(),
      attempt: async (work) => await work(),
      applyConfig,
      refreshConfig: vi.fn(async () => {}),
      refreshModels: vi.fn(async () => {}),
      errorMessage: (e) => String(e),
    });

    await actions.selectModel("openrouter/anthropic/claude-opus-4");
    expect(calls[0]).toEqual({
      method: "model/select",
      params: { model: "openrouter/anthropic/claude-opus-4" },
    });
    expect(state.models[0]?.active).toBe(true);
    expect(state.providers[0]?.active).toBe(true);
    expect(applyConfig).toHaveBeenCalledTimes(1);

    await actions.toggleFavorite("openrouter/anthropic/claude-opus-4", true);
    expect(calls[1]).toEqual({
      method: "model/favorite",
      params: { model: "openrouter/anthropic/claude-opus-4", favorite: true },
    });
    expect(state.favorites).toEqual(["openrouter/anthropic/claude-opus-4"]);
    expect(state.models[0]?.favorite).toBe(true);

    await actions.saveModelOverrides({
      model: "openrouter/anthropic/claude-opus-4",
      contextWindow: 200_000,
      allowFallbacks: false,
    });
    expect(calls[2]).toEqual({
      method: "model/overrides/save",
      params: {
        model: "openrouter/anthropic/claude-opus-4",
        contextWindow: 200_000,
        allowFallbacks: false,
      },
    });
    expect(state.modelOverrides["openrouter/anthropic/claude-opus-4"]).toEqual({
      context_window: 200_000,
      allow_fallbacks: false,
    });

    await actions.setRole("review", "ollama/qwen3-coder");
    expect(calls[3]).toEqual({
      method: "roles/set",
      params: { role: "review", model: "ollama/qwen3-coder" },
    });
    expect(state.roles).toEqual({ review: "ollama/qwen3-coder" });
  });
});
