// The window once abacus is installed: projects and sessions on the left; in
// the middle the open thread, settings, the start page when no project is
// open, or setup until a provider is connected, with the terminal pane
// beneath; the turn's changed files on the right when asked for.

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { useAbacus } from "../context.js";
import { RunCommand, type RunRequest } from "../runCommand.js";
import { nextEffort } from "../windowCommands.js";
import { BrowserPane, useBrowserPane } from "./BrowserPane.js";
import { ChangesPane } from "./ChangesPane.js";
import { Composer } from "./Composer.js";
import { Conversation } from "./Conversation.js";
import { Crashed } from "./Crashed.js";
import { Home } from "./Home.js";
import { ModelSwitcherModal } from "./ModelSwitcher.js";
import { Settings } from "./Settings.js";
import { Setup } from "./Setup.js";
import { Sidebar } from "./Sidebar.js";
import { TasksPanel, useTasksPanel } from "./TasksPanel.js";
import { TerminalPane } from "./TerminalPane.js";
import { TopBar } from "./TopBar.js";

export function Workspace() {
  const phase = useAbacus((state) => state.phase);
  const view = useAbacus((state) => state.view);
  const needsSetup = useAbacus((state) => state.needsSetup);
  const emptyThread = useAbacus(
    (state) => state.thread !== null && state.thread.items.length === 0 && !state.thread.turnId,
  );
  const platform = useAbacus((state) => state.appInfo?.platform);
  const hasThread = useAbacus((state) => state.thread !== null);
  const effort = useAbacus((state) => state.thread?.reasoningEffort ?? null);
  const setReasoningEffort = useAbacus((state) => state.setReasoningEffort);
  const openModelSwitcher = useAbacus((state) => state.openModelSwitcher);
  const modelSwitcherOpen = useAbacus((state) => state.modelSwitcherOpen);
  const closeModelSwitcher = useAbacus((state) => state.closeModelSwitcher);
  const changedFiles = useAbacus((state) => state.thread?.changedFiles.length ?? 0);
  const turnChanges = useAbacus((state) => state.turnChanges);
  const showChanges = useAbacus((state) => state.showChanges);
  const threadId = useAbacus((state) => state.thread?.threadId ?? null);
  const workspace = useAbacus((state) => state.workspace?.workspace ?? null);
  const hasTasks = useAbacus(
    (state) => Boolean(state.capabilities.tasks) && state.tasks.length > 0,
  );
  const tasks = useTasksPanel();
  const browser = useBrowserPane();
  const [changesOpen, setChangesOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(false);
  // Mounted on first open and kept, hidden, after: closing the pane must not
  // kill the shells in it.
  const [terminalUsed, setTerminalUsed] = useState(false);
  const terminalAvailable = phase === "ready" && workspace !== null;
  const toggleTerminal = () => {
    setTerminalUsed(true);
    setTerminalOpen((open) => !open);
  };
  // A command run from the conversation shows the terminal and goes to it.
  const [runRequest, setRunRequest] = useState<RunRequest | null>(null);
  const runCommand = useMemo(
    () =>
      terminalAvailable
        ? (command: string) => {
            setTerminalUsed(true);
            setTerminalOpen(true);
            setRunRequest((last) => ({ command, seq: (last?.seq ?? 0) + 1 }));
          }
        : null,
    [terminalAvailable],
  );

  // Ctrl+` shows and hides the terminal, as in most editors.
  useEffect(() => {
    if (!terminalAvailable) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.altKey && !event.metaKey && event.code === "Backquote") {
        event.preventDefault();
        setTerminalUsed(true);
        setTerminalOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [terminalAvailable]);

  // Ctrl+T steps the reasoning effort, as it does in the terminal app. Inside
  // the terminal pane the key belongs to the shell.
  useEffect(() => {
    if (phase !== "ready" || !hasThread) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".xterm")) return;
      if (event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
        if (event.key.toLowerCase() === "t") {
          event.preventDefault();
          void setReasoningEffort(nextEffort(effort));
          return;
        }
      }
      // Cmd/Ctrl+K or Cmd/Ctrl+M toggles the unified Model Switcher.
      const mod =
        platform === "darwin" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (mod && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase();
        if (key === "k" || key === "m") {
          event.preventDefault();
          if (modelSwitcherOpen) closeModelSwitcher();
          else openModelSwitcher(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    phase,
    hasThread,
    effort,
    setReasoningEffort,
    platform,
    modelSwitcherOpen,
    openModelSwitcher,
    closeModelSwitcher,
  ]);

  // Leaving the project leaves its terminals; the next one starts new shells.
  useEffect(() => {
    setTerminalUsed((used) => used && workspace !== null);
    if (workspace === null) setTerminalOpen(false);
  }, [workspace]);

  // The kit's platform variants (title-bar safe areas) key off these classes.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("platform-mac-desktop", platform === "darwin");
    root.classList.toggle("platform-windows-desktop", platform === "win32");
    root.classList.toggle("platform-linux-desktop", platform === "linux");
  }, [platform]);

  // A turn that changed files offers its changes without forcing the pane open.
  useEffect(() => {
    if (changedFiles === 0 && !turnChanges) setChangesOpen(false);
  }, [changedFiles, turnChanges]);

  // "View changes" under a turn's edits opens the pane on them; another
  // thread's turns are not this one's.
  useEffect(() => {
    if (turnChanges) setChangesOpen(true);
  }, [turnChanges]);
  useEffect(() => showChanges(null), [threadId, showChanges]);
  const closeChanges = () => {
    setChangesOpen(false);
    showChanges(null);
  };

  return (
    <div className="flex h-full">
      {sidebarOpen ? <Sidebar platform={platform} /> : null}
      {/* The start pages' glow spans the top bar too, so it has no seam. */}
      <div
        className={cn(
          "relative flex min-w-0 flex-1 flex-col",
          view === "chat" &&
            (phase === "welcome" || (phase === "ready" && emptyThread)) &&
            "abacus-glow",
        )}
      >
        <TopBar
          platform={platform}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          changesOpen={changesOpen}
          onToggleChanges={() => (changesOpen ? closeChanges() : setChangesOpen(true))}
          terminalOpen={terminalOpen}
          onToggleTerminal={terminalAvailable ? toggleTerminal : undefined}
          tasksOpen={tasks.open}
          tasksRunning={tasks.running}
          onToggleTasks={hasTasks || tasks.open ? () => tasks.setOpen(!tasks.open) : undefined}
          browserOpen={browser.open}
          onToggleBrowser={phase === "ready" ? () => browser.setOpen(!browser.open) : undefined}
        />
        {tasks.open && phase === "ready" ? (
          <TasksPanel
            expanded={tasks.expanded}
            onExpandedChange={tasks.setExpanded}
            onClose={() => tasks.setOpen(false)}
          />
        ) : null}
        <div className="flex min-h-0 flex-1">
          {/* The conversation keeps room to read; the panes beside it give way. */}
          <div className="flex min-w-[min(360px,100%)] flex-1 flex-col">
            <main className={cn("flex min-h-0 min-w-0 flex-1 flex-col")}>
              {view === "settings" ? (
                <Settings />
              ) : phase === "welcome" ? (
                <Home />
              ) : phase === "crashed" ? (
                <Crashed />
              ) : phase === "connecting" ? (
                <Connecting />
              ) : needsSetup ? (
                <Setup />
              ) : (
                <RunCommand.Provider value={runCommand}>
                  <Conversation />
                  <Composer />
                </RunCommand.Provider>
              )}
            </main>
            {terminalUsed && workspace ? (
              <TerminalPane
                key={workspace}
                open={terminalOpen && view === "chat"}
                onClose={() => setTerminalOpen(false)}
                runRequest={runRequest}
              />
            ) : null}
          </div>
          {changesOpen && phase === "ready" && view === "chat" ? (
            <ChangesPane onClose={closeChanges} />
          ) : null}
          {browser.open && phase === "ready" && view === "chat" ? (
            <BrowserPane
              expanded={browser.expanded}
              covered={tasks.open}
              onExpandedChange={browser.setExpanded}
              onClose={() => browser.setOpen(false)}
              width={browser.width}
              onWidthChange={browser.setWidth}
            />
          ) : null}
        </div>
      </div>
      <ModelSwitcherModal />
    </div>
  );
}

function Connecting() {
  const workspace = useAbacus((state) => state.workspace);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-foreground-subtle">
      <span className="size-2 animate-pulse rounded-full bg-brand" />
      <span className="text-ui-base">
        Starting abacus{workspace ? ` in ${workspace.name}` : ""}…
      </span>
    </div>
  );
}
