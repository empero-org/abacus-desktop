// Settings → Model tab: active model picker, reasoning effort, global
// background roles (Auxiliary, Safety reviewer, Subagent, Compaction), and
// collapsible per-model Advanced overrides.

import { useState, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useAbacus } from "../context.js";
import { EFFORT_LABELS, ROLES, overrideBadges } from "../models.js";
import type { ReasoningEffort } from "../protocol.js";
import { AdvancedOverridesSection } from "./ModelOverrides.js";
import { ModelPickerDialog } from "./ModelSwitcher.js";

const EFFORTS: { value: ReasoningEffort | "auto"; label: string }[] = [
  { value: "auto", label: "Auto" },
  ...(Object.keys(EFFORT_LABELS) as ReasoningEffort[]).map((key) => ({
    value: key,
    label: EFFORT_LABELS[key],
  })),
];

export function ModelTab() {
  const thread = useAbacus((state) => state.thread);
  const ready = useAbacus((state) => state.phase === "ready");
  const openModelSwitcher = useAbacus((state) => state.openModelSwitcher);
  const setReasoningEffort = useAbacus((state) => state.setReasoningEffort);
  const roles = useAbacus((state) => state.roles);
  const setRole = useAbacus((state) => state.setRole);
  const models = useAbacus((state) => state.models);
  const modelOverrides = useAbacus((state) => state.modelOverrides);
  const running = Boolean(thread?.turnId);
  const midTurn = useAbacus((state) => Boolean(state.capabilities.settingsMidTurn));
  const capabilities = useAbacus((state) => state.capabilities);

  const [pickingRole, setPickingRole] = useState<string | null>(null);

  if (!thread || !ready) {
    return (
      <ModelSection
        title="Model"
        hint="Open a project to configure your active model and background roles."
      >
        <div className="px-4 py-3.5 text-ui-sm text-foreground-subtlest">No project open.</div>
      </ModelSection>
    );
  }

  const activeModel = thread.model;
  const activeEntry = models.find((m) => m.id === activeModel);
  const overrides = modelOverrides[activeModel] ?? activeEntry?.overrides ?? null;
  const badges = overrideBadges(overrides);
  const activeRoleMeta = ROLES.find((r) => r.id === pickingRole);

  return (
    <>
      <ModelSection
        title="Model"
        hint="Saved to ~/.abacus/config.toml so the terminal and desktop share one active model."
      >
        <ModelRow
          label="Active model"
          hint={
            running ? (
              midTurn ? (
                "The running turn keeps its model; a switch applies from the next turn."
              ) : (
                "Change it between turns."
              )
            ) : (
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono">{activeModel || "None selected"}</span>
                {badges.map((badge) => (
                  <span
                    key={badge}
                    className="rounded bg-selected px-1.5 py-px font-mono text-[11px] text-foreground-subtle"
                  >
                    {badge}
                  </span>
                ))}
              </span>
            )
          }
        >
          <Button
            variant="outline"
            onClick={() => openModelSwitcher(null)}
            disabled={running && !midTurn}
            className="gap-2"
          >
            <SearchIcon className="size-3.5" />
            Switch model…
          </Button>
        </ModelRow>

        <ModelRow label="Reasoning effort">
          <Select
            value={thread.reasoningEffort ?? "auto"}
            onValueChange={(value) =>
              void setReasoningEffort(value === "auto" ? null : (value as ReasoningEffort))
            }
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EFFORTS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ModelRow>
      </ModelSection>

      <ModelSection
        title="Background roles"
        hint="Global across models — switching your main conversation model never drops your fast auxiliary or safety reviewer model."
      >
        {ROLES.filter((role) => !role.capability || capabilities[role.capability]).map((role) => {
          const assigned = roles[role.id] ?? "";
          return (
            <ModelRow
              key={role.id}
              label={role.label}
              hint={
                <span className="flex flex-col gap-0.5">
                  <span>{role.help}</span>
                  <span className="font-mono text-foreground-subtle">
                    {assigned || `Inherits ${role.fallback}`}
                  </span>
                </span>
              }
            >
              <div className="flex items-center gap-1.5">
                {assigned ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void setRole(role.id, null)}
                    className="text-foreground-subtle"
                  >
                    Inherit
                  </Button>
                ) : null}
                <Button variant="outline" size="sm" onClick={() => setPickingRole(role.id)}>
                  {assigned ? "Change" : "Choose…"}
                </Button>
              </div>
            </ModelRow>
          );
        })}
      </ModelSection>

      {activeModel ? <AdvancedOverridesSection key={activeModel} modelRef={activeModel} /> : null}

      <ModelPickerDialog
        open={pickingRole !== null}
        onOpenChange={(open) => {
          if (!open) setPickingRole(null);
        }}
        title={activeRoleMeta ? `Choose ${activeRoleMeta.label}` : "Choose role model"}
        selectedModel={pickingRole ? (roles[pickingRole] ?? "") : ""}
        onSelect={(modelRef) => {
          if (pickingRole) void setRole(pickingRole, modelRef);
          setPickingRole(null);
        }}
      />
    </>
  );
}

function ModelSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="abacus-label">{title}</h2>
        {hint ? <p className="text-ui-sm text-foreground-subtlest">{hint}</p> : null}
      </div>
      <div className="flex flex-col divide-y rounded-xl border bg-card">{children}</div>
    </section>
  );
}

function ModelRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-6 px-4 py-3.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-ui-base">{label}</span>
        {hint ? <span className="text-ui-sm text-foreground-subtlest">{hint}</span> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
