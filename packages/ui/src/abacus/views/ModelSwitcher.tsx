// Unified Model Switcher: live fuzzy search across all configured providers,
// provider filter pills, inline reasoning effort selector, grouped
// Pinned / Recent / All models when unfiltered, star pin/unpin toggle, and
// single-click model switching. Also reusable for picking background role models.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { LoaderCircleIcon, PlusIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog.js";
import { useAbacus } from "../context.js";
import { EFFORT_LABELS, EFFORT_ORDER, groupUnifiedModels, searchUnifiedModels } from "../models.js";
import type { ReasoningEffort, UnifiedModelEntry } from "../protocol.js";
import { FilterPill, SwitcherModelRow, SwitcherSectionHeader } from "./ModelRow.js";

interface FlatRow {
  key: string;
  entry: UnifiedModelEntry;
}

/** Global Model Switcher modal opened from the composer pill, Cmd/Ctrl+K/M, Settings, or `/model`. */
export function ModelSwitcherModal() {
  const open = useAbacus((state) => state.modelSwitcherOpen);
  const initialProvider = useAbacus((state) => state.modelSwitcherProvider);
  const close = useAbacus((state) => state.closeModelSwitcher);
  const activeModel = useAbacus((state) => state.thread?.model ?? "");
  const selectModel = useAbacus((state) => state.selectModel);
  const running = useAbacus((state) => Boolean(state.thread?.turnId));
  const midTurn = useAbacus((state) => Boolean(state.capabilities.settingsMidTurn));

  return (
    <ModelPickerDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="Switch model"
      selectedModel={activeModel}
      initialProvider={initialProvider}
      showEffort
      disabled={running && !midTurn}
      disabledHint="Finish or interrupt the current turn before switching models."
      onSelect={(model) => {
        close();
        void selectModel(model);
      }}
    />
  );
}

/** Reusable cross-provider searchable model dialog (used by ModelSwitcherModal and role pickers). */
export function ModelPickerDialog({
  open,
  onOpenChange,
  title = "Select model",
  selectedModel,
  initialProvider = null,
  showEffort = false,
  disabled = false,
  disabledHint,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  selectedModel: string;
  initialProvider?: string | null;
  showEffort?: boolean;
  disabled?: boolean;
  disabledHint?: string;
  onSelect: (modelRef: string) => void;
}) {
  const models = useAbacus((state) => state.models);
  const loading = useAbacus((state) => state.modelsLoading);
  const providers = useAbacus((state) => state.providers);
  const favorites = useAbacus((state) => state.favorites);
  const recentModels = useAbacus((state) => state.recentModels);
  const effort = useAbacus((state) => state.thread?.reasoningEffort ?? null);
  const setReasoningEffort = useAbacus((state) => state.setReasoningEffort);
  const toggleFavorite = useAbacus((state) => state.toggleFavorite);
  const refreshModels = useAbacus((state) => state.refreshModels);
  const setSettingsTab = useAbacus((state) => state.setSettingsTab);

  const [query, setQuery] = useState("");
  const [providerFilter, setProviderFilter] = useState<string | null>(initialProvider);
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setProviderFilter(initialProvider);
    setHighlight(0);
    if (models.length === 0 && !loading) void refreshModels();
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialProvider]);

  const providerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of models) counts.set(entry.provider, (counts.get(entry.provider) ?? 0) + 1);
    return counts;
  }, [models]);

  const trimmed = query.trim();
  const isSearching = trimmed.length > 0;

  const grouped = useMemo(
    () =>
      isSearching ? null : groupUnifiedModels(models, favorites, recentModels, providerFilter),
    [isSearching, models, favorites, recentModels, providerFilter],
  );

  const searchResults = useMemo(
    () =>
      isSearching
        ? searchUnifiedModels(models, trimmed, {
            provider: providerFilter,
            favorites,
            recent: recentModels,
          }).slice(0, 200)
        : [],
    [isSearching, models, trimmed, providerFilter, favorites, recentModels],
  );

  const flatRows = useMemo<FlatRow[]>(() => {
    if (isSearching) return searchResults.map((entry) => ({ key: `search:${entry.id}`, entry }));
    if (!grouped) return [];
    return [
      ...grouped.pinned.map((entry) => ({ key: `pinned:${entry.id}`, entry })),
      ...grouped.recent.map((entry) => ({ key: `recent:${entry.id}`, entry })),
      ...grouped.all.slice(0, 250).map((entry) => ({ key: `all:${entry.id}`, entry })),
    ];
  }, [isSearching, searchResults, grouped]);

  const customRef = useMemo(() => {
    if (!trimmed) return null;
    const candidate = trimmed.includes("/")
      ? trimmed
      : providerFilter
        ? `${providerFilter}/${trimmed}`
        : null;
    if (!candidate) return null;
    if (models.some((entry) => entry.id.toLowerCase() === candidate.toLowerCase())) return null;
    return candidate;
  }, [trimmed, providerFilter, models]);

  const totalItems = flatRows.length + (customRef ? 1 : 0);

  useEffect(() => setHighlight(0), [trimmed, providerFilter]);
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-row-index="${highlight}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (totalItems === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((idx) => (idx + 1) % totalItems);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((idx) => (idx - 1 + totalItems) % totalItems);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (disabled) return;
      if (highlight < flatRows.length) onSelect(flatRows[highlight]!.entry.id);
      else if (customRef) onSelect(customRef);
    }
  };

  const renderRows = (items: UnifiedModelEntry[], prefix: string, offset: number) =>
    items.map((entry, i) => {
      const idx = offset + i;
      return (
        <SwitcherModelRow
          key={`${prefix}:${entry.id}`}
          entry={entry}
          rowIndex={idx}
          active={entry.id === selectedModel}
          highlighted={highlight === idx}
          disabled={disabled}
          onHover={() => setHighlight(idx)}
          onSelect={() => onSelect(entry.id)}
          onToggleFavorite={() => void toggleFavorite(entry.id)}
        />
      );
    });

  const recentStart = grouped ? grouped.pinned.length : 0;
  const allStart = grouped ? grouped.pinned.length + grouped.recent.length : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>

        <div className="flex items-center gap-2 border-b px-3.5 py-2.5">
          <SearchIcon className="size-4 shrink-0 text-foreground-subtlest" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search models across all providers…"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-ui-base text-foreground outline-none placeholder:text-foreground-subtlest"
            aria-label="Search models"
          />
          <button
            type="button"
            onClick={() => void refreshModels({ provider: providerFilter, refresh: true })}
            disabled={loading}
            className="rounded-md p-1.5 text-foreground-subtle hover:bg-hover hover:text-foreground disabled:opacity-50"
            title="Refresh model catalog"
            aria-label="Refresh model catalog"
          >
            {loading ? (
              <LoaderCircleIcon className="size-3.5 animate-spin" />
            ) : (
              <RefreshCwIcon className="size-3.5" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b bg-background/40 px-3.5 py-2">
          <FilterPill
            active={providerFilter === null}
            onClick={() => setProviderFilter(null)}
            label={`All (${models.length})`}
          />
          {providers.map((provider) => {
            const count = providerCounts.get(provider.id) ?? provider.modelCount;
            return (
              <FilterPill
                key={provider.id}
                active={providerFilter === provider.id}
                onClick={() => setProviderFilter(provider.id)}
                label={
                  count !== null && count !== undefined
                    ? `${provider.name} (${count})`
                    : provider.name
                }
              />
            );
          })}
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              setSettingsTab("providers", { addProvider: true });
            }}
            className="ml-auto flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-ui-sm text-foreground-subtle hover:border-brand/50 hover:text-foreground"
          >
            <PlusIcon className="size-3" />
            Add provider
          </button>
        </div>

        {showEffort ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2">
            <span className="text-ui-sm text-foreground-subtlest">Reasoning effort</span>
            <div
              className="flex flex-wrap items-center gap-0.5 rounded-lg bg-background p-0.5"
              role="radiogroup"
              aria-label="Reasoning effort"
            >
              {EFFORT_ORDER.map((level) => {
                const label = level === null ? "Auto" : EFFORT_LABELS[level];
                const selected = effort === level;
                return (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => void setReasoningEffort(level as ReasoningEffort | null)}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-ui-sm text-foreground-subtle transition-colors hover:text-foreground",
                      selected && "bg-card-selected text-foreground shadow-sm",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {disabled && disabledHint ? (
          <div className="border-b bg-warning/10 px-3.5 py-1.5 text-ui-sm text-warning">
            {disabledHint}
          </div>
        ) : null}

        <div
          ref={listRef}
          role="listbox"
          aria-label="Models"
          className="flex max-h-[55vh] flex-col overflow-y-auto py-1.5"
        >
          {isSearching ? (
            renderRows(searchResults, "search", 0)
          ) : grouped ? (
            <>
              {grouped.pinned.length > 0 ? (
                <>
                  <SwitcherSectionHeader label="Pinned" />
                  {renderRows(grouped.pinned, "pinned", 0)}
                </>
              ) : null}
              {grouped.recent.length > 0 ? (
                <>
                  <SwitcherSectionHeader label="Recent" />
                  {renderRows(grouped.recent, "recent", recentStart)}
                </>
              ) : null}
              {grouped.all.length > 0 ? (
                <>
                  <SwitcherSectionHeader
                    label={
                      providerFilter
                        ? `${providers.find((p) => p.id === providerFilter)?.name ?? providerFilter} models`
                        : "All models"
                    }
                  />
                  {renderRows(grouped.all.slice(0, 250), "all", allStart)}
                  {grouped.all.length > 250 ? (
                    <p className="px-3.5 py-2 text-ui-sm text-foreground-subtlest">
                      Showing 250 of {grouped.all.length} models — type to search all of them.
                    </p>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}

          {customRef ? (
            <button
              type="button"
              role="option"
              data-row-index={flatRows.length}
              aria-selected={highlight === flatRows.length}
              disabled={disabled}
              onMouseEnter={() => setHighlight(flatRows.length)}
              onClick={() => onSelect(customRef)}
              className={cn(
                "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-ui-sm hover:bg-hover disabled:opacity-50",
                highlight === flatRows.length && "bg-hover",
              )}
            >
              <span className="text-foreground-subtle">Use</span>
              <span className="font-mono text-foreground">{customRef}</span>
              <span className="text-foreground-subtlest">as typed</span>
            </button>
          ) : null}

          {loading && models.length === 0 ? (
            <div className="flex items-center gap-2 px-3.5 py-6 text-ui-sm text-foreground-subtlest">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading models across configured providers…
            </div>
          ) : totalItems === 0 ? (
            <div className="px-3.5 py-6 text-ui-sm text-foreground-subtlest">
              {isSearching
                ? `No models matching "${trimmed}". Type provider/model to use a custom id.`
                : "No models found. Configure a provider or refresh the catalog."}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
