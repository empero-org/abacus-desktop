// The window once abacus is installed: projects and sessions on the left; in
// the middle a dockable row of panes (Code, Chat with its terminal beneath,
// and Browser) that can be reordered by dragging or one-click move buttons;
// the turn's changed files on the right when asked for.

import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { cn } from "@/components/lib/utils.js";
import { useAbacus } from "../context.js";
import { useCodeContext } from "../codeContext.js";
import { RunCommand, type RunRequest } from "../runCommand.js";
import { nextEffort } from "../windowCommands.js";
import { BrowserPane, useBrowserPane } from "./BrowserPane.js";
import { ChangesPane } from "./ChangesPane.js";
import { CodePane } from "./CodePane.js";
import { Composer } from "./Composer.js";
import { Conversation } from "./Conversation.js";
import { Crashed } from "./Crashed.js";
import { ChatDockHeader, ConnectingView, DockDivider } from "./DockChrome.js";
import {
  cycleDockOrder,
  loadDockOrder,
  loadDockWeights,
  movePane,
  PANE_MIN_WIDTH,
  reorderPane,
  saveDockOrder,
  saveDockWeights,
  startDividerDrag,
  visiblePanes,
  type PaneId,
} from "./dockLayout.js";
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
  const workspaceName = useAbacus((state) => state.workspace?.name);
  const hasTasks = useAbacus(
    (state) => Boolean(state.capabilities.tasks) && state.tasks.length > 0,
  );
  const tasks = useTasksPanel();
  const browser = useBrowserPane();
  const [changesOpen, setChangesOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [dockOrder, setDockOrder] = useState<PaneId[]>(loadDockOrder);
  const [dockWeights, setDockWeights] = useState<Record<PaneId, number>>(loadDockWeights);
  const [dragPane, setDragPane] = useState<PaneId | null>(null);
  const [dropTarget, setDropTarget] = useState<PaneId | null>(null);
  const [resizing, setResizing] = useState(false);
  const paneRefs = useRef<Partial<Record<PaneId, HTMLDivElement | null>>>({});

  // Mounted on first open and kept, hidden, after: closing the pane must not
  // kill the shells in it.
  const [terminalUsed, setTerminalUsed] = useState(false);
  const terminalAvailable = phase === "ready" && workspace !== null;
  const codeAvailable = phase === "ready" && workspace !== null;
  const toggleTerminal = () => {
    setTerminalUsed(true);
    setTerminalOpen((open) => !open);
  };
  const toggleCode = () => setCodeOpen((open) => !open);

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

  // Persist dock order and pane weights.
  useEffect(() => saveDockOrder(dockOrder), [dockOrder]);
  useEffect(() => saveDockWeights(dockWeights), [dockWeights]);

  // Ctrl+` toggles terminal; Cmd/Ctrl+E toggles the Code pane.
  useEffect(() => {
    if (!terminalAvailable) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.altKey && !event.metaKey && event.code === "Backquote") {
        event.preventDefault();
        setTerminalUsed(true);
        setTerminalOpen((open) => !open);
        return;
      }
      const mod =
        platform === "darwin" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        setCodeOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [terminalAvailable, platform]);

  // Ctrl+T steps the reasoning effort; Cmd/Ctrl+K or Cmd/Ctrl+M toggles Model Switcher.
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

  const focusTarget = useCodeContext((state) => state.focusTarget);
  const clearCodeContext = useCodeContext((state) => state.clearCodeContext);
  useEffect(() => {
    if (focusTarget && codeAvailable) setCodeOpen(true);
  }, [focusTarget, codeAvailable]);

  // Leaving the project leaves its terminals and closes the code pane.
  useEffect(() => {
    setTerminalUsed((used) => used && workspace !== null);
    clearCodeContext();
    if (workspace === null) {
      setTerminalOpen(false);
      setCodeOpen(false);
    }
  }, [workspace, clearCodeContext]);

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

  // "View changes" under a turn's edits opens the pane on them.
  useEffect(() => {
    if (turnChanges) setChangesOpen(true);
  }, [turnChanges]);
  useEffect(() => showChanges(null), [threadId, showChanges]);
  const closeChanges = () => {
    setChangesOpen(false);
    showChanges(null);
  };

  const showCode = codeOpen && codeAvailable && view === "chat";
  const showBrowser = browser.open && phase === "ready" && view === "chat";
  const visible = useMemo(
    () => visiblePanes(dockOrder, { code: showCode, browser: showBrowser }),
    [dockOrder, showCode, showBrowser],
  );
  const multiPane = visible.length > 1;

  const startDrag = (id: PaneId) => (event: DragEvent<HTMLElement>) => {
    setDragPane(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  };
  const endDrag = () => {
    setDragPane(null);
    setDropTarget(null);
  };
  const startResize =
    (leftId: PaneId, rightId: PaneId) => (event: ReactPointerEvent<HTMLDivElement>) => {
      const leftEl = paneRefs.current[leftId];
      const rightEl = paneRefs.current[rightId];
      if (!leftEl || !rightEl) return;
      event.preventDefault();
      startDividerDrag({
        handle: event.currentTarget,
        pointerId: event.pointerId,
        startX: event.clientX,
        leftEl,
        rightEl,
        leftId,
        rightId,
        startWeights: dockWeights,
        onWeights: setDockWeights,
        onResizingChange: setResizing,
      });
    };

  const renderPane = (id: PaneId, idx: number) => {
    const canMoveLeft = idx > 0;
    const canMoveRight = idx < visible.length - 1;
    const onMoveLeft = () => setDockOrder((order) => movePane(order, visible, id, -1));
    const onMoveRight = () => setDockOrder((order) => movePane(order, visible, id, 1));

    if (id === "code" && workspace) {
      return (
        <CodePane
          workspace={workspace}
          platform={platform}
          onClose={() => setCodeOpen(false)}
          canMoveLeft={canMoveLeft}
          canMoveRight={canMoveRight}
          onMoveLeft={onMoveLeft}
          onMoveRight={onMoveRight}
          onDragStart={startDrag("code")}
          onDragEnd={endDrag}
        />
      );
    }

    if (id === "browser") {
      return (
        <BrowserPane
          docked
          dockPosition={idx}
          resizing={resizing}
          expanded={browser.expanded}
          covered={tasks.open || dragPane !== null}
          onExpandedChange={browser.setExpanded}
          onClose={() => browser.setOpen(false)}
          width={browser.width}
          onWidthChange={browser.setWidth}
          canMoveLeft={canMoveLeft}
          canMoveRight={canMoveRight}
          onMoveLeft={onMoveLeft}
          onMoveRight={onMoveRight}
          onDragStart={startDrag("browser")}
          onDragEnd={endDrag}
        />
      );
    }

    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {multiPane ? (
          <ChatDockHeader
            canMoveLeft={canMoveLeft}
            canMoveRight={canMoveRight}
            onMoveLeft={onMoveLeft}
            onMoveRight={onMoveRight}
            onDragStart={startDrag("chat")}
            onDragEnd={endDrag}
          />
        ) : null}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {view === "settings" ? (
            <Settings />
          ) : phase === "welcome" ? (
            <Home />
          ) : phase === "crashed" ? (
            <Crashed />
          ) : phase === "connecting" ? (
            <ConnectingView workspaceName={workspaceName} />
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
    );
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
          codeOpen={codeOpen}
          onToggleCode={codeAvailable ? toggleCode : undefined}
          browserOpen={browser.open}
          onToggleBrowser={phase === "ready" ? () => browser.setOpen(!browser.open) : undefined}
          onSwapPanes={
            multiPane ? () => setDockOrder((order) => cycleDockOrder(order, visible)) : undefined
          }
        />
        {tasks.open && phase === "ready" ? (
          <TasksPanel
            expanded={tasks.expanded}
            onExpandedChange={tasks.setExpanded}
            onClose={() => tasks.setOpen(false)}
          />
        ) : null}
        <div className="flex min-h-0 flex-1">
          {visible.map((id, idx) => (
            <Fragment key={id}>
              {idx > 0 ? (
                <DockDivider
                  label={`Resize ${visible[idx - 1]} and ${id}`}
                  resizing={resizing}
                  onPointerDown={startResize(visible[idx - 1]!, id)}
                />
              ) : null}
              <div
                ref={(el) => {
                  paneRefs.current[id] = el;
                }}
                onDragOver={(event) => {
                  if (!dragPane || dragPane === id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dropTarget !== id) setDropTarget(id);
                }}
                onDragLeave={() => {
                  if (dropTarget === id) setDropTarget(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragPane && dragPane !== id) {
                    setDockOrder((order) => reorderPane(order, dragPane, id));
                  }
                  endDrag();
                }}
                className={cn(
                  "flex min-h-0 flex-col",
                  dropTarget === id && dragPane !== id && "ring-2 ring-inset ring-brand/60",
                )}
                style={{
                  flex: multiPane ? `${dockWeights[id]} 1 0%` : "1 1 0%",
                  minWidth: multiPane ? `min(${PANE_MIN_WIDTH[id]}px, 100%)` : "min(360px, 100%)",
                }}
              >
                {renderPane(id, idx)}
              </div>
            </Fragment>
          ))}
          {changesOpen && phase === "ready" && view === "chat" ? (
            <ChangesPane onClose={closeChanges} />
          ) : null}
        </div>
      </div>
      <ModelSwitcherModal />
    </div>
  );
}
