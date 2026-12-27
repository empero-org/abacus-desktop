// Settings → Agent tab: core limits, trust, compaction, token compression,
// and collapsible Advanced controls (one stream, training traces, Windows shell).

import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.js";
import { useAbacus } from "../context.js";
import type { AgentMode, WindowsShell } from "../protocol.js";
import { LimitInput } from "./Form.js";
import { Row, Section, Segmented, TOGGLE } from "./SettingsParts.js";

const MODES: { value: AgentMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "yolo", label: "YOLO" },
];

const MODE_HINTS: Record<AgentMode, string> = {
  auto: "A reviewer model checks anything beyond edits in this project; you are asked only when it cannot decide.",
  yolo: "Everything runs without review or asking, for this session.",
};

const SHELLS: { value: WindowsShell; label: string }[] = [
  { value: "cmd", label: "cmd" },
  { value: "powershell", label: "PowerShell" },
];

export function AgentTab() {
  const thread = useAbacus((state) => state.thread);
  const ready = useAbacus((state) => state.phase === "ready");
  const setMode = useAbacus((state) => state.setMode);
  const idleCompaction = useAbacus((state) => state.idleCompaction);
  const setIdleCompaction = useAbacus((state) => state.setIdleCompaction);
  const goalAudit = useAbacus((state) => state.goalAudit);
  const canAuditGoals = useAbacus((state) => Boolean(state.capabilities.goalAudit));
  const canIdleCompact = useAbacus((state) => Boolean(state.capabilities.idleCompaction));
  const limits = useAbacus((state) => state.agentLimits);
  const maxTimers = useAbacus((state) => state.maxTimers);
  const setAgentLimit = useAbacus((state) => state.setAgentLimit);
  const projectTrusted = useAbacus((state) => state.projectTrusted);
  const tokenCompression = useAbacus((state) => state.tokenCompression);
  const oneStream = useAbacus((state) => state.oneStream);
  const traceEnabled = useAbacus((state) => state.traceEnabled);
  const writeConfigValue = useAbacus((state) => state.writeConfigValue);
  // Set only when the project's abacus runs on Windows, which may not be this
  // computer: a project on a server runs the server's shell.
  const windowsShell = useAbacus((state) => state.windowsShell);
  const setWindowsShell = useAbacus((state) => state.setWindowsShell);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  if (!thread || !ready) {
    return (
      <Section title="Agent" hint="Open a project to change mode, limits, and agent behavior.">
        <div className="px-4 py-3.5 text-ui-sm text-foreground-subtlest">No project open.</div>
      </Section>
    );
  }

  const advancedCustomized = oneStream || !traceEnabled;

  return (
    <>
      <Section
        title="Agent"
        hint="Saved to ~/.abacus/config.toml so the terminal and desktop share the same limits and safeguards."
      >
        <Row label="Mode" hint={MODE_HINTS[thread.mode]}>
          <Segmented value={thread.mode} options={MODES} onChange={(mode) => void setMode(mode)} />
        </Row>
        {limits ? (
          <>
            <Row
              label="Steps per turn"
              hint="Model round trips (each with its tool calls) one turn may take before it stops; another message carries on. 1 to 1,024."
            >
              <LimitInput
                value={limits.maxSteps}
                min={1}
                max={1024}
                label="Steps per turn"
                onChange={(value) => void setAgentLimit("max_steps", value)}
              />
            </Row>
            <Row
              label="Tool output kept"
              hint="Characters of each tool result the model sees; the rest is cut. 2,000 to 200,000."
            >
              <LimitInput
                value={limits.toolOutputLimit}
                min={2_000}
                max={200_000}
                label="Tool output kept"
                onChange={(value) => void setAgentLimit("tool_output_limit", value)}
              />
            </Row>
          </>
        ) : null}
        <Row
          label="Max timers"
          hint="Wake-up timers the model may have waiting at once. Set to 0 to disable the timer tool. 0 to 64."
        >
          <LimitInput
            value={maxTimers}
            min={0}
            max={64}
            label="Max timers"
            onChange={(value) => void setAgentLimit("max_timers", value)}
          />
        </Row>
        <Row
          label="Trust this project"
          hint="Allow project-local plugins, hooks, and MCP servers defined in this workspace to load."
        >
          <Segmented
            value={projectTrusted ? "on" : "off"}
            options={TOGGLE}
            onChange={(value) => void writeConfigValue("project_trust", value === "on")}
          />
        </Row>
        {canIdleCompact ? (
          <Row
            label="Idle compaction"
            hint="When a long session sits idle for about 4½ minutes, it is summarised while the provider still has it cached, so your next message does not resend the whole history. Not for local servers."
          >
            <Segmented
              value={idleCompaction ? "on" : "off"}
              options={TOGGLE}
              onChange={(value) => void setIdleCompaction(value === "on")}
            />
          </Row>
        ) : null}
        {canAuditGoals ? (
          <Row
            label="Goal audit"
            hint="Before a goal counts as complete, a read-only agent that did not do the work checks it against your files and sends back what is missing. Costs a second agent's tokens; its model is under Model."
          >
            <Segmented
              value={goalAudit ? "on" : "off"}
              options={TOGGLE}
              onChange={(value) => void writeConfigValue("goal_audit", value === "on")}
            />
          </Row>
        ) : null}
        <Row
          label="Token compression"
          hint="Balanced high-savings mode that trims redundant upstream tokens on long threads."
        >
          <Segmented
            value={tokenCompression ? "on" : "off"}
            options={TOGGLE}
            onChange={(value) => void writeConfigValue("token_compression", value === "on")}
          />
        </Row>
      </Section>

      <Collapsible
        open={advancedOpen}
        onOpenChange={setAdvancedOpen}
        className="rounded-xl border bg-card"
      >
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-4 py-3 text-left text-ui-sm text-foreground-subtle hover:text-foreground">
          <ChevronRightIcon
            className={cn("size-3.5 shrink-0 transition-transform", advancedOpen && "rotate-90")}
          />
          <span className="min-w-0 flex-1">Advanced</span>
          {advancedCustomized ? (
            <span className="rounded-full bg-selected px-2 py-px text-[11px] text-foreground-subtle">
              customized
            </span>
          ) : null}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col divide-y border-t">
            <Row
              label="One stream"
              hint="Allow only one non-subagent upstream model request at a time across sessions."
            >
              <Segmented
                value={oneStream ? "on" : "off"}
                options={TOGGLE}
                onChange={(value) => void writeConfigValue("one_stream", value === "on")}
              />
            </Row>
            <Row
              label="Training traces"
              hint="Capture local tool-use traces on disk for evaluation or fine-tuning. Never leaves your machine."
            >
              <Segmented
                value={traceEnabled ? "on" : "off"}
                options={TOGGLE}
                onChange={(value) => void writeConfigValue("trace_enabled", value === "on")}
              />
            </Row>
            {windowsShell ? (
              <Row
                label="Windows shell"
                hint="What the agent's bash tool runs commands through on Windows. The tool tells the model which, so it writes the right syntax."
              >
                <Segmented
                  value={windowsShell}
                  options={SHELLS}
                  onChange={(shell) => void setWindowsShell(shell)}
                />
              </Row>
            ) : null}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}
