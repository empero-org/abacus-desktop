// Row and pill subcomponents for the Unified Model Switcher.

import { BrainIcon, EyeIcon, StarIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { overrideBadges, priceLabel, tokensLabel } from "../models.js";
import type { UnifiedModelEntry } from "../protocol.js";

export function FilterPill({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-ui-sm transition-colors",
        active
          ? "border-brand/50 bg-selected text-foreground"
          : "border-transparent bg-background text-foreground-subtle hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

export function SwitcherSectionHeader({ label }: { label: string }) {
  return <div className="abacus-label px-3.5 pt-2.5 pb-1 first:pt-1">{label}</div>;
}

export function SwitcherModelRow({
  entry,
  rowIndex,
  active,
  highlighted,
  disabled,
  onHover,
  onSelect,
  onToggleFavorite,
}: {
  entry: UnifiedModelEntry;
  rowIndex: number;
  active: boolean;
  highlighted: boolean;
  disabled: boolean;
  onHover: () => void;
  onSelect: () => void;
  onToggleFavorite: () => void;
}) {
  const badges = overrideBadges(entry.overrides);
  const cost = priceLabel(entry.inputCost, entry.outputCost);

  return (
    <div
      role="option"
      data-row-index={rowIndex}
      aria-selected={active}
      onMouseEnter={onHover}
      onClick={() => {
        if (!disabled) onSelect();
      }}
      className={cn(
        "group flex cursor-pointer items-center gap-2 px-3.5 py-1.5 text-left transition-colors",
        highlighted && "bg-hover",
        active && !highlighted && "bg-selected/60",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onToggleFavorite();
        }}
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded text-foreground-subtlest hover:text-foreground",
          entry.favorite
            ? "text-amber-500 hover:text-amber-400"
            : "opacity-35 group-hover:opacity-100",
        )}
        aria-label={entry.favorite ? `Unpin ${entry.id}` : `Pin ${entry.id}`}
        title={entry.favorite ? "Unpin model" : "Pin model"}
      >
        <StarIcon className={cn("size-3.5", entry.favorite && "fill-current")} />
      </button>

      <span
        className={cn("size-1.5 shrink-0 rounded-full", active ? "bg-brand" : "bg-transparent")}
        aria-hidden="true"
      />

      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 truncate font-mono text-ui-sm">
          <span className="text-foreground-subtlest">{entry.provider}/</span>
          <span className="text-foreground">{entry.model}</span>
        </span>
        {badges.map((badge) => (
          <span
            key={badge}
            className="shrink-0 rounded bg-selected px-1.5 py-px font-mono text-[11px] text-foreground-subtle"
          >
            {badge}
          </span>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-2 text-ui-sm text-foreground-subtlest">
        {entry.contextLength ? (
          <span className="tabular-nums">{tokensLabel(entry.contextLength)}</span>
        ) : null}
        {cost ? <span className="tabular-nums">{cost}</span> : null}
        {entry.reasoning ? (
          <span title="Reasoning">
            <BrainIcon className="size-3.5 text-foreground-subtle" />
          </span>
        ) : null}
        {entry.vision ? (
          <span title="Vision">
            <EyeIcon className="size-3.5 text-foreground-subtle" />
          </span>
        ) : null}
      </div>
    </div>
  );
}
