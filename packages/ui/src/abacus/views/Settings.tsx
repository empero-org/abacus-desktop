// Settings: tabbed into Model, Providers, Agent, Search, and General
// (Appearance, Sync & Sharing, About & Updates). Agent, search & model
// settings are abacus's own (~/.abacus/config.toml), so a change here is the
// change `/config` would make in the terminal.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BotIcon,
  MonitorIcon,
  MoonIcon,
  PlugIcon,
  RefreshCwIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SunIcon,
  XIcon,
} from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { useAbacus } from "../context.js";
import type { SettingsTab } from "../state.js";
import { AgentTab } from "./AgentSettings.js";
import { ModelTab } from "./ModelSettings.js";
import { ProviderList } from "./Providers.js";
import { SearchTab } from "./SearchSettings.js";
import { Row, Section, Segmented, TOGGLE } from "./SettingsParts.js";
import { Updates } from "./Updates.js";
import { chooseColorScheme, useColorSchemeChoice, type ColorScheme } from "../useColorScheme.js";
import {
  chooseContentWidth,
  useContentWidthChoice,
  type ContentWidth,
} from "../useContentWidth.js";

const TABS: { value: SettingsTab; label: string; icon: typeof SparklesIcon }[] = [
  { value: "model", label: "Model", icon: SparklesIcon },
  { value: "providers", label: "Providers", icon: PlugIcon },
  { value: "agent", label: "Agent", icon: BotIcon },
  { value: "search", label: "Search", icon: SearchIcon },
  { value: "general", label: "General", icon: SlidersHorizontalIcon },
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

        <nav
          className="flex flex-wrap gap-1 border-b pb-2.5"
          role="tablist"
          aria-label="Settings sections"
        >
          {TABS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setSettingsTab(value)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-ui-sm font-medium transition-colors",
                tab === value
                  ? "bg-card-selected text-foreground shadow-sm"
                  : "text-foreground-subtle hover:bg-hover hover:text-foreground",
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex flex-col gap-8">
          {tab === "model" ? <ModelTab /> : null}
          {tab === "providers" ? <ProvidersTab /> : null}
          {tab === "agent" ? <AgentTab /> : null}
          {tab === "search" ? <SearchTab /> : null}
          {tab === "general" ? (
            <>
              <Appearance />
              <SyncAndSharing />
              <About />
            </>
          ) : null}
        </div>
      </div>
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
  const ready = useAbacus((state) => state.phase === "ready");
  const showThinking = useAbacus((state) => state.showThinking);
  const draftReplies = useAbacus((state) => state.draftReplies);
  const writeConfigValue = useAbacus((state) => state.writeConfigValue);

  return (
    <Section title="Appearance">
      <Row label="Theme">
        <Segmented value={scheme} options={SCHEMES} onChange={chooseColorScheme} />
      </Row>
      <Row label="Content width" hint="How wide the conversation and composer grow.">
        <Segmented value={width} options={WIDTHS} onChange={chooseContentWidth} />
      </Row>
      <Row
        label="Show thinking"
        hint="Display the model's reasoning blocks in the transcript when the provider streams them."
      >
        <Segmented
          value={showThinking ? "on" : "off"}
          options={TOGGLE}
          disabled={!ready}
          onChange={(value) => void writeConfigValue("show_thinking", value === "on")}
        />
      </Row>
      <Row
        label="Draft next message"
        hint="Suggest a likely follow-up in the empty composer after a turn finishes."
      >
        <Segmented
          value={draftReplies ? "on" : "off"}
          options={TOGGLE}
          disabled={!ready}
          onChange={(value) => void writeConfigValue("draft_replies", value === "on")}
        />
      </Row>
    </Section>
  );
}

function SyncAndSharing() {
  const ready = useAbacus((state) => state.phase === "ready");
  const remoteAutoShare = useAbacus((state) => state.remoteAutoShare);
  const writeConfigValue = useAbacus((state) => state.writeConfigValue);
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
      title="Sync & Sharing"
      hint={
        <>
          Sessions sync across your devices when signed in. Sign in or out with{" "}
          <code className="font-mono">abacus sync login</code> and{" "}
          <code className="font-mono">abacus sync logout</code> in a terminal.
        </>
      }
    >
      <Row
        label="Auto-share sessions"
        hint="Automatically share interactive sessions through Abacus Sync so they can be followed or steered remotely."
      >
        <Segmented
          value={remoteAutoShare ? "on" : "off"}
          options={TOGGLE}
          disabled={!ready}
          onChange={(value) => void writeConfigValue("remote_auto_share", value === "on")}
        />
      </Row>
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
    <Section title="About & Updates">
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
