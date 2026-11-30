import { describe, expect, it } from "vitest";
import type { ModelCardEntry, ProviderEntry, UnifiedModelEntry } from "./protocol.js";
import {
  filterModels,
  groupUnifiedModels,
  headersLine,
  isOpenRouterProvider,
  modelFacts,
  overrideBadges,
  parseTokens,
  plural,
  providerKeyBadge,
  searchUnifiedModels,
  splitRef,
  tokensLabel,
} from "./models.js";

function makeUnified(id: string, overrides: Partial<UnifiedModelEntry> = {}): UnifiedModelEntry {
  const { provider, model } = splitRef(id);
  return {
    id,
    provider,
    providerName: provider.charAt(0).toUpperCase() + provider.slice(1),
    model,
    name: null,
    contextLength: 200_000,
    maxOutputTokens: 16_000,
    inputCost: 3,
    outputCost: 15,
    reasoning: false,
    vision: false,
    active: false,
    favorite: false,
    recent: false,
    ...overrides,
  };
}

describe("models helpers", () => {
  it("splits provider/model references at the first slash", () => {
    expect(splitRef("openrouter/openai/gpt-5")).toEqual({
      provider: "openrouter",
      model: "openai/gpt-5",
    });
    expect(splitRef("bare-model")).toEqual({ provider: "", model: "bare-model" });
  });

  it("formats token labels and parses token inputs", () => {
    expect(tokensLabel(200_000)).toBe("200k");
    expect(tokensLabel(1_048_576)).toBe("1.05m");
    expect(tokensLabel(4096)).toBe("4k");
    expect(parseTokens("")).toBe("");
    expect(parseTokens("auto")).toBe("");
    expect(parseTokens("128k")).toBe(128_000);
    expect(parseTokens("1.5m")).toBe(1_500_000);
    expect(parseTokens("not-a-number")).toBeNull();
  });

  it("formats override badges for non-default overrides", () => {
    expect(
      overrideBadges({
        context_window: 1_000_000,
        max_output_tokens: 16_000,
        reasoning_effort: "high",
        tool_format: "hermes",
        upstreams: ["Anthropic"],
      }),
    ).toEqual(["1m ctx", "16k out", "high", "hermes", "Anthropic"]);
    expect(overrideBadges({ tool_format: "auto", upstreams: [] })).toEqual([]);
    expect(overrideBadges(null)).toEqual([]);
  });

  it("detects OpenRouter providers by id or baseUrl", () => {
    expect(isOpenRouterProvider("openrouter")).toBe(true);
    expect(isOpenRouterProvider("custom-or", "https://openrouter.ai/api/v1")).toBe(true);
    expect(isOpenRouterProvider("ollama", "http://localhost:11434/v1")).toBe(false);
  });

  it("fuzzy-searches across providers and breaks ties with pinned/recent", () => {
    const catalog = [
      makeUnified("openrouter/anthropic/claude-opus-4", {
        name: "Claude Opus 4",
        favorite: true,
      }),
      makeUnified("kojo/claude-opus-4", {
        name: "Claude Opus 4",
        recent: true,
      }),
      makeUnified("ollama/qwen3-coder", { name: "Qwen3 Coder" }),
    ];

    const opus = searchUnifiedModels(catalog, "opus", {
      favorites: ["openrouter/anthropic/claude-opus-4"],
      recent: ["kojo/claude-opus-4"],
    });
    expect(opus.map((m) => m.id)).toEqual([
      "openrouter/anthropic/claude-opus-4",
      "kojo/claude-opus-4",
    ]);

    const scoped = searchUnifiedModels(catalog, "claude", { provider: "kojo" });
    expect(scoped.map((m) => m.id)).toEqual(["kojo/claude-opus-4"]);

    const fuzzy = searchUnifiedModels(catalog, "q3c");
    expect(fuzzy.map((m) => m.id)).toEqual(["ollama/qwen3-coder"]);
  });

  it("groups unfiltered models into Pinned, Recent (non-pinned), and All", () => {
    const catalog = [
      makeUnified("openrouter/anthropic/claude-opus-4", { favorite: true, recent: true }),
      makeUnified("ollama/qwen3-coder", { recent: true }),
      makeUnified("kojo/gpt-5"),
    ];
    const grouped = groupUnifiedModels(
      catalog,
      ["openrouter/anthropic/claude-opus-4"],
      ["openrouter/anthropic/claude-opus-4", "ollama/qwen3-coder"],
    );
    expect(grouped.pinned.map((m) => m.id)).toEqual(["openrouter/anthropic/claude-opus-4"]);
    expect(grouped.recent.map((m) => m.id)).toEqual(["ollama/qwen3-coder"]);
    expect(grouped.all.map((m) => m.id)).toEqual([
      "openrouter/anthropic/claude-opus-4",
      "ollama/qwen3-coder",
      "kojo/gpt-5",
    ]);
  });

  it("formats provider key badges cleanly", () => {
    const base: ProviderEntry = {
      id: "openrouter",
      name: "OpenRouter",
      baseUrl: "https://openrouter.ai/api/v1",
      protocol: "chat-completions",
      apiKeyEnv: "OPENROUTER_API_KEY",
      key: "OPENROUTER_API_KEY",
      keyMissing: false,
      hasStoredKey: false,
      authHeader: null,
      authFormat: null,
      tokenCommand: "",
      headers: {},
      body: "",
      remove: [],
      systemPrefix: null,
      requestUrl: null,
      modelsUrl: null,
      models: [],
      local: false,
      active: true,
      modelCount: 501,
    };
    expect(providerKeyBadge(base)).toEqual({ label: "✓ env", tone: "ok" });
    expect(providerKeyBadge({ ...base, key: "stored", hasStoredKey: true })).toEqual({
      label: "✓ stored",
      tone: "ok",
    });
    expect(providerKeyBadge({ ...base, local: true, key: "none" })).toEqual({
      label: "● local",
      tone: "local",
    });
    expect(providerKeyBadge({ ...base, keyMissing: true })).toEqual({
      label: "! missing key",
      tone: "missing",
    });
  });

  it("filters single-provider cards and formats facts, headers and plurals", () => {
    const cards: ModelCardEntry[] = [
      {
        id: "p/gpt-5",
        model: "gpt-5",
        name: "GPT 5",
        contextLength: 200_000,
        maxOutputTokens: 16_000,
        inputCost: 3,
        outputCost: 15,
        vision: true,
        reasoning: true,
      },
      {
        id: "p/free-local",
        model: "free-local",
        name: null,
        contextLength: 32_000,
        maxOutputTokens: null,
        inputCost: 0,
        outputCost: 0,
        vision: false,
        reasoning: false,
      },
    ];
    expect(filterModels(cards, "gpt").map((c) => c.model)).toEqual(["gpt-5"]);
    expect(modelFacts(cards[0]!)).toBe("200k ctx · $3/$15");
    expect(modelFacts(cards[1]!)).toBe("32k ctx · free");
    expect(headersLine({ "X-Title": "abacus", "X-Env": "dev" })).toBe(
      "X-Title: abacus; X-Env: dev",
    );
    expect(plural(1, "model")).toBe("1 model");
    expect(plural(4, "model")).toBe("4 models");
  });
});
