// Settings: tabbed into Model, Providers, Agent, and General (Appearance, Sync,
// About). Agent & model settings are abacus's own (~/.abacus/config.toml), so a
// change here is the change `/config` would make in the terminal.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MonitorIcon, MoonIcon, RefreshCwIcon, SunIcon, XIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { useAbacus } from "../context.js";
import type { AgentMode, WindowsShell } from "../protocol.js";
import type { SettingsTab } from "../state.js";
import { LimitInput } from "./Form.js";
import { ModelTab } from "./ModelSettings.js";
import { ProviderList } from "./Providers.js";
import { Updates } from "./Updates.js";
import { chooseColorScheme, useColorSchemeChoice, type ColorScheme } from "../useColorScheme.js";
import {
  chooseContentWidth,
  useContentWidthChoice,
  type ContentWidth,
} from "../useContentWidth.js";

const TABS: { value: SettingsTab; label: string }[] = [
  { value: "model", label: "Model" },
  { value: "providers", label: "Providers" },
  { value: "agent", label: "Agent" },
  { value: "general", label: "General" },
];

export function Settings() {
  const setView = useAbacus((state) => state.setView);
  const tab = useAbacus((state) => state.settingsTab);
  const setSettingsTab = useAbacus((state) => state.setSettingsTab);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setView("chat");
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [setView]);

  return (
    <div className="flex min-h-0 flex-1 justify-center overflow-y-auto px-6 pt-6 pb-16">
      <div className="flex w-full max-w-2xl flex-col gap-6">
        <header className="flex items-center justify-between">
          <h1 className="text-[22px] font-medium tracking-tight">Settings</h1>
          <button
            type="button"
            onClick={() => setView("chat")}
            className="rounded-md p-1.5 text-foreground-subtle hover:bg-hover hover:text-foreground"
            aria-label="Close settings"
          >
            <XIcon className="size-4" />
          </button>
        </header>

        <nav className="flex gap-1 border-b pb-2" role="tablist" aria-label="Settings sections">
          {TABS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              role="tab"
              aria-selected={tab === entry.value}
              onClick={() => setSettingsTab(entry.value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-ui-sm font-medium transition-colors",
                tab === entry.value
                  ? "bg-card-selected text-foreground shadow-sm"
                  : "text-foreground-subtle hover:bg-hover hover:text-foreground",
              )}
            >
              {entry.label}
            </button>
          ))}
        </nav>

        <div className="flex flex-col gap-8">
          {tab === "model" ? <ModelTab /> : null}
          {tab === "providers" ? <ProvidersTab /> : null}
          {tab === "agent" ? <AgentTab /> : null}
          {tab === "general" ? (
            <>
              <Appearance />
              <Sync />
              <About />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Section({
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

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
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

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: { value: T; label: string; icon?: typeof SunIcon }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex rounded-lg bg-background p-0.5" role="radiogroup">
      {options.map(({ value: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          disabled={disabled}
          onClick={() => onChange(option)}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-3 py-1 text-ui-sm text-foreground-subtle hover:text-foreground disabled:opacity-50",
            option === value && "bg-card-selected text-foreground shadow-sm",
          )}
        >
          {Icon ? <Icon className="size-3.5" /> : null}
          {label}
        </button>
      ))}
    </div>
  );
}

function ProvidersTab() {
  const ready = useAbacus((state) => state.phase === "ready");
  if (!ready) {
    return (
      <Section title="Providers" hint="Open a project to add or edit API providers.">
        <div className="px-4 py-3.5 text-ui-sm text-foreground-subtlest">No project open.</div>
      </Section>
    );
  }
  return (
    <Section
      title="Providers"
      hint="API connections abacus talks to. Models are discovered automatically and addressed as provider/model."
    >
      <ProviderList />
    </Section>
  );
}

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

const TOGGLE: { value: "on" | "off"; label: string }[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

function AgentTab() {
  const thread = useAbacus((state) => state.thread);
  const ready = useAbacus((state) => state.phase === "ready");
  const setMode = useAbacus((state) => state.setMode);
  const idleCompaction = useAbacus((state) => state.idleCompaction);
  const setIdleCompaction = useAbacus((state) => state.setIdleCompaction);
  const canIdleCompact = useAbacus((state) => Boolean(state.capabilities.idleCompaction));
  const limits = useAbacus((state) => state.agentLimits);
  const setAgentLimit = useAbacus((state) => state.setAgentLimit);
  // Set only when the project's abacus runs on Windows, which may not be this
  // computer: a project on a server runs the server's shell.
  const windowsShell = useAbacus((state) => state.windowsShell);
  const setWindowsShell = useAbacus((state) => state.setWindowsShell);

  if (!thread || !ready) {
    return (
      <Section title="Agent" hint="Open a project to change mode, limits, and shell settings.">
        <div className="px-4 py-3.5 text-ui-sm text-foreground-subtlest">No project open.</div>
      </Section>
    );
  }

  return (
    <Section
      title="Agent"
      hint="Saved to your abacus settings, so the terminal uses the same limits and shell."
    >
      <Row label="Mode" hint={MODE_HINTS[thread.mode]}>
        <Segmented value={thread.mode} options={MODES} onChange={(mode) => void setMode(mode)} />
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
      {limits ? (
        <>
          <Row
            label="Steps per turn"
            hint="Model round trips (each with its tool calls) one turn may take before it stops; another message carries on. 1 to 1024."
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
    </Section>
  );
}

const SCHEMES: { value: ColorScheme; label: string; icon: typeof SunIcon }[] = [
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "system", label: "System", icon: MonitorIcon },
];

const WIDTHS: { value: ContentWidth; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "wide", label: "Wide" },
  { value: "wider", label: "Wider" },
  { value: "full", label: "Full" },
];

function Appearance() {
  const scheme = useColorSchemeChoice();
  const width = useContentWidthChoice();
  return (
    <Section title="Appearance">
      <Row label="Theme">
        <Segmented value={scheme} options={SCHEMES} onChange={chooseColorScheme} />
      </Row>
      <Row label="Content width" hint="How wide the conversation and composer grow.">
        <Segmented value={width} options={WIDTHS} onChange={chooseContentWidth} />
      </Row>
    </Section>
  );
}

function Sync() {
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!window.abacus) return;
    setLoading(true);
    try {
      setStatus(await window.abacus.syncStatus());
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Section
      title="Abacus Sync"
      hint={
        <>
          Sessions sync across your devices when signed in. Sign in or out with{" "}
          <code className="font-mono">abacus sync login</code> and{" "}
          <code className="font-mono">abacus sync logout</code> in a terminal.
        </>
      }
    >
      <div className="flex items-start gap-3 px-4 py-3.5">
        <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-ui-sm leading-relaxed whitespace-pre-wrap text-foreground-subtle">
          {status ?? "Checking…"}
        </pre>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-md p-1.5 text-foreground-subtle hover:bg-hover hover:text-foreground"
          aria-label="Refresh sync status"
        >
          <RefreshCwIcon className={cn("size-3.5", loading && "animate-spin")} />
        </button>
      </div>
    </Section>
  );
}

function About() {
  const appInfo = useAbacus((state) => state.appInfo);
  const cli = useAbacus((state) => state.cli);
  const serverVersion = useAbacus((state) => state.serverVersion);
  const focus = useAbacus((state) => state.settingsFocus);
  // "Update available" in the sidebar opens settings here.
  const updates = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus === "updates") updates.current?.scrollIntoView({ block: "center" });
  }, [focus]);
  const link = (url: string, label: string) => (
    <button
      type="button"
      onClick={() => void window.abacus?.openExternal(url)}
      className="text-brand hover:underline"
    >
      {label}
    </button>
  );

  return (
    <Section title="About">
      <Row label="Abacus desktop">
        <span className="font-mono text-ui-sm text-foreground-subtle">
          {appInfo?.version ?? "—"}
        </span>
      </Row>
      <Row label="abacus CLI" hint={cli && cli.state !== "missing" ? cli.path : undefined}>
        <span className="font-mono text-ui-sm text-foreground-subtle">
          {cli?.state === "missing" ? "not installed" : (serverVersion ?? cli?.version ?? "—")}
        </span>
      </Row>
      {cli && cli.state !== "missing" ? (
        <div ref={updates}>
          <Updates />
        </div>
      ) : null}
      <div className="flex gap-4 px-4 py-3.5 text-ui-sm">
        {link("https://abacus.empero.org", "abacus.empero.org")}
        {link("https://github.com/empero-org/abacus", "Source")}
      </div>
    </Section>
  );
}
