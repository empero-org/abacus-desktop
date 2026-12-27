// Pure helpers for the model-first UI: splitting `provider/model` references,
// formatting token windows, pricing and override badges, fuzzy-ranking the
// unified model catalog, grouping pinned/recent/all models, and formatting
// provider key badges and header lines.

import type {
  ModelCardEntry,
  ModelOverrides,
  Protocol,
  ProviderEntry,
  ReasoningEffort,
  UnifiedModelEntry,
} from "./protocol.js";

export const PROTOCOLS: { value: Protocol; label: string }[] = [
  { value: "chat-completions", label: "Chat Completions" },
  { value: "responses", label: "Responses" },
  { value: "anthropic", label: "Anthropic Messages" },
];

export const EFFORT_LABELS: Record<ReasoningEffort, string> = {
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
};

export const EFFORT_ORDER: (ReasoningEffort | null)[] = [
  null,
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

export const DEFAULT_TOOL_FORMATS: string[] = [
  "auto",
  "none",
  "hermes",
  "qwen",
  "llama3_json",
  "mistral",
  "glm",
  "kimi",
  "deepseek",
  "json",
];

/** `1 model`, `3 models`. */
export function plural(count: number, one: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${one}s`;
}

/** `openrouter/openai/gpt-5` → provider `openrouter`, model `openai/gpt-5`. */
export function splitRef(reference: string): { provider: string; model: string } {
  const slash = reference.indexOf("/");
  if (slash === -1) return { provider: "", model: reference };
  return { provider: reference.slice(0, slash), model: reference.slice(slash + 1) };
}

/** `128k`, `1m`, `1.05m`, `4096`: the scale a context window is quoted at. */
export function tokensLabel(tokens: number): string {
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(2))}m`;
  if (tokens >= 1_000) return `${Math.floor(tokens / 1_000)}k`;
  return String(tokens);
}

/** Whether a provider is OpenRouter (the only provider with upstream routing overrides). */
export function isOpenRouterProvider(providerId: string, baseUrl?: string | null): boolean {
  if (providerId.toLowerCase() === "openrouter") return true;
  return Boolean(baseUrl && baseUrl.toLowerCase().includes("openrouter.ai"));
}

/** Short badges describing non-default per-model overrides (`1m ctx`, `16k out`, …). */
export function overrideBadges(overrides?: ModelOverrides | null): string[] {
  if (!overrides) return [];
  const badges: string[] = [];
  if (overrides.context_window) badges.push(`${tokensLabel(overrides.context_window)} ctx`);
  if (overrides.max_output_tokens) badges.push(`${tokensLabel(overrides.max_output_tokens)} out`);
  if (overrides.reasoning_effort) badges.push(overrides.reasoning_effort);
  if (overrides.tool_format && overrides.tool_format !== "auto") badges.push(overrides.tool_format);
  if (overrides.upstreams && overrides.upstreams.length > 0) {
    badges.push(
      overrides.upstreams.length === 1
        ? overrides.upstreams[0]!
        : `${overrides.upstreams.length} upstreams`,
    );
  }
  return badges;
}

/**
 * Fuzzy subsequence match score. Returns -1 when `needle` does not match
 * `haystack`; higher scores indicate tighter, earlier, word-boundary matches.
 */
function fuzzyScore(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (!n) return 0;
  const exact = h.indexOf(n);
  if (exact !== -1) {
    const boundary =
      exact === 0 || h[exact - 1] === "/" || h[exact - 1] === "-" || h[exact - 1] === " ";
    return 1000 + (boundary ? 200 : 0) - exact;
  }
  let score = 0;
  let hi = 0;
  let streak = 0;
  for (let ni = 0; ni < n.length; ni++) {
    const ch = n[ni]!;
    const found = h.indexOf(ch, hi);
    if (found === -1) return -1;
    const boundary =
      found === 0 || h[found - 1] === "/" || h[found - 1] === "-" || h[found - 1] === " ";
    if (found === hi) {
      streak += 1;
      score += 15 + streak * 5;
    } else {
      streak = 0;
      score += boundary ? 12 : 4;
    }
    hi = found + 1;
  }
  return score;
}

/**
 * Rank unified models across all providers for a live search query.
 * Every whitespace-separated word must match `provider/model`, display name, or
 * provider name; pinned and recent models break ties to the top.
 */
export function searchUnifiedModels(
  models: UnifiedModelEntry[],
  query: string,
  options?: { provider?: string | null; favorites?: string[]; recent?: string[] },
): UnifiedModelEntry[] {
  const provider = options?.provider ?? null;
  const scoped = provider ? models.filter((entry) => entry.provider === provider) : models;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return scoped;

  const favSet = new Set(options?.favorites ?? []);
  const recentIndex = new Map((options?.recent ?? []).map((id, i) => [id, i]));

  const scored: { entry: UnifiedModelEntry; score: number; pinned: boolean; recentRank: number }[] =
    [];
  for (const entry of scoped) {
    const slash = entry.model.lastIndexOf("/");
    const tail = slash === -1 ? entry.model : entry.model.slice(slash + 1);
    let total = 0;
    let matched = true;
    for (const word of words) {
      const tailScore = fuzzyScore(tail, word);
      const modelScore = fuzzyScore(entry.model, word);
      const idScore = fuzzyScore(entry.id, word);
      const nameScore = entry.name ? fuzzyScore(entry.name, word) : -1;
      const provScore = fuzzyScore(entry.providerName, word);
      const best = Math.max(
        tailScore >= 0 ? tailScore + 60 : -1,
        modelScore >= 0 ? modelScore + 50 : -1,
        idScore,
        nameScore,
        provScore >= 0 ? provScore - 50 : -1,
      );
      if (best < 0) {
        matched = false;
        break;
      }
      total += best;
    }
    if (!matched) continue;
    const pinned = entry.favorite || favSet.has(entry.id);
    const recentRank = recentIndex.has(entry.id)
      ? recentIndex.get(entry.id)!
      : entry.recent
        ? 99
        : 999;
    scored.push({ entry, score: total, pinned, recentRank });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.recentRank !== b.recentRank) return a.recentRank - b.recentRank;
    return a.entry.id.localeCompare(b.entry.id);
  });

  return scored.map((item) => item.entry);
}

/**
 * Split unfiltered models into Pinned, Recent (excluding pinned so top sections
 * do not duplicate), and All models, optionally filtered to one provider.
 */
export function groupUnifiedModels(
  models: UnifiedModelEntry[],
  favorites: string[],
  recent: string[],
  provider: string | null = null,
): {
  pinned: UnifiedModelEntry[];
  recent: UnifiedModelEntry[];
  all: UnifiedModelEntry[];
} {
  const scoped = provider ? models.filter((entry) => entry.provider === provider) : models;
  const byId = new Map(scoped.map((entry) => [entry.id, entry]));

  const pinned: UnifiedModelEntry[] = [];
  const pinnedIds = new Set<string>();
  for (const id of favorites) {
    const entry = byId.get(id);
    if (entry && !pinnedIds.has(id)) {
      pinned.push(entry);
      pinnedIds.add(id);
    }
  }
  for (const entry of scoped) {
    if (entry.favorite && !pinnedIds.has(entry.id)) {
      pinned.push(entry);
      pinnedIds.add(entry.id);
    }
  }

  const recentEntries: UnifiedModelEntry[] = [];
  const recentIds = new Set<string>();
  for (const id of recent) {
    if (pinnedIds.has(id) || recentIds.has(id)) continue;
    const entry = byId.get(id);
    if (entry) {
      recentEntries.push(entry);
      recentIds.add(id);
    }
  }

  return { pinned, recent: recentEntries, all: scoped };
}

/**
 * The models matching what was typed (used by the single-provider Setup picker):
 * every word must appear in the id or the name, and ids that start with the
 * first word come first.
 */
export function filterModels(models: ModelCardEntry[], query: string): ModelCardEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return models;
  const haystack = (card: ModelCardEntry) => `${card.model} ${card.name ?? ""}`.toLowerCase();
  const matching = models.filter((card) => words.every((word) => haystack(card).includes(word)));
  const first = words[0]!;
  const leads = (card: ModelCardEntry) =>
    card.model.toLowerCase().startsWith(first) || card.model.toLowerCase().includes(`/${first}`);
  return [...matching.filter(leads), ...matching.filter((card) => !leads(card))];
}

/** Format input/output price per million tokens (`$15/$75`, `free`, or null). */
export function priceLabel(inputCost: number | null, outputCost: number | null): string | null {
  if (inputCost === null || outputCost === null) return null;
  if (inputCost === 0 && outputCost === 0) return "free";
  return `$${price(inputCost)}/$${price(outputCost)}`;
}

/** A model's facts beside its name: `200k ctx · $3/$15`. */
export function modelFacts(
  card: Pick<ModelCardEntry, "contextLength" | "inputCost" | "outputCost">,
): string {
  const facts: string[] = [];
  if (card.contextLength) facts.push(`${tokensLabel(card.contextLength)} ctx`);
  const cost = priceLabel(card.inputCost, card.outputCost);
  if (cost) facts.push(cost);
  return facts.join(" · ");
}

function price(value: number): string {
  return String(Number(value.toPrecision(3)));
}

/** Compact key status badge for the Providers list (`✓ env`, `✓ stored`, `● local`, `! missing key`). */
export function providerKeyBadge(provider: ProviderEntry): {
  label: string;
  tone: "ok" | "local" | "missing";
} {
  if (provider.keyMissing) return { label: "! missing key", tone: "missing" };
  if (provider.local) return { label: "● local", tone: "local" };
  const lower = provider.key.toLowerCase();
  if (provider.hasStoredKey && !lower.includes("env")) return { label: "✓ stored", tone: "ok" };
  if (
    lower.includes("env") ||
    (provider.apiKeyEnv && lower.includes(provider.apiKeyEnv.toLowerCase()))
  ) {
    return { label: "✓ env", tone: "ok" };
  }
  if (lower.includes("stored") || lower.includes("credentials"))
    return { label: "✓ stored", tone: "ok" };
  if (lower.includes("command")) return { label: "✓ cmd", tone: "ok" };
  return { label: `✓ ${provider.key}`, tone: "ok" };
}

/** Headers as the one line the app server reads back: `Name: value; Other: value`. */
export function headersLine(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}`)
    .join("; ");
}

/**
 * A token count as typed: `128k`, `1m`, `200000`, or empty for "auto".
 * Null when it is not one; the app server has the last word either way.
 */
export function parseTokens(text: string): number | "" | null {
  const value = text.trim().toLowerCase().replace(/[_,]/g, "");
  if (!value || value === "auto") return "";
  const match = /^(\d+(?:\.\d+)?)([km])?$/.exec(value);
  if (!match) return null;
  const scale = match[2] === "m" ? 1_000_000 : match[2] === "k" ? 1_000 : 1;
  return Math.round(Number(match[1]) * scale);
}

/** Global background roles (`settings.roles`), independent of the active conversation model. */
export const ROLES: {
  id: string;
  label: string;
  help: string;
  fallback: string;
  /** What an app server that has the role says it can do. */
  capability?: string;
}[] = [
  {
    id: "aux",
    label: "Auxiliary model",
    help: "Background calls: fetched pages, large outputs, and quick drafts.",
    fallback: "active model",
  },
  {
    id: "review",
    label: "Safety reviewer",
    help: "Judges risky actions in AUTO mode. Assigning a fast, small model makes AUTO approvals snappier.",
    fallback: "auxiliary model",
  },
  {
    id: "subagent",
    label: "Subagent model",
    help: "Delegated agents when no explicit model is requested.",
    fallback: "active model",
  },
  {
    id: "audit",
    label: "Goal auditor",
    help: "Checks finished goals when Goal audit is on, under Agent. A model other than the one doing the work sees more.",
    fallback: "subagent model",
    capability: "goalAudit",
  },
  {
    id: "compaction",
    label: "Compaction model",
    help: "Rolling summaries of long sessions; worth keeping on a capable model.",
    fallback: "active model",
  },
];
