// Shared dockable pane header controls and empty states.

import type { DragEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Code2Icon,
  GripVerticalIcon,
  MessageSquareIcon,
  PanelLeftIcon,
  SearchIcon,
  SparklesIcon,
  SquareArrowOutUpRightIcon,
  XIcon,
} from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.js";
import { BrandMark } from "./BrandMark.js";

export function DockIconButton({
  label,
  onClick,
  disabled,
  active,
  side = "bottom",
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  side?: "top" | "bottom";
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          className={cn(
            "shrink-0 rounded-md p-1.5 text-foreground-subtle hover:bg-hover hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent",
            active && "bg-selected text-foreground",
          )}
          aria-label={label}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ChatDockHeader({
  canMoveLeft,
  canMoveRight,
  onMoveLeft,
  onMoveRight,
  onDragStart,
  onDragEnd,
}: {
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="flex h-10 shrink-0 items-center gap-1 border-b px-2 select-none"
    >
      <div className="flex cursor-grab items-center gap-1.5 text-ui-sm font-medium text-foreground active:cursor-grabbing">
        <GripVerticalIcon className="size-3.5 text-foreground-subtlest" />
        <MessageSquareIcon className="size-3.5 text-brand" />
        <span>Chat</span>
      </div>
      <div className="min-w-0 flex-1" />
      <DockIconButton label="Move pane left" disabled={!canMoveLeft} onClick={onMoveLeft}>
        <ArrowLeftIcon className="size-3.5" />
      </DockIconButton>
      <DockIconButton label="Move pane right" disabled={!canMoveRight} onClick={onMoveRight}>
        <ArrowRightIcon className="size-3.5" />
      </DockIconButton>
    </div>
  );
}

export function BrowserEmptyState({ onDetect }: { onDetect: () => void }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
      <BrandMark className="size-7 text-foreground-subtle" />
      <h3 className="text-ui-lg font-medium">Browse with abacus</h3>
      <p className="max-w-sm text-ui-sm text-foreground-subtle">
        Type a URL, or ask abacus to open a site. It can read pages, click and type here while you
        watch.
      </p>
      <p className="text-ui-sm text-foreground-subtlest">
        Preview your app instead?{" "}
        <button type="button" onClick={onDetect} className="text-brand hover:underline">
          Detect dev server
        </button>
      </p>
    </div>
  );
}

export function ConnectingView({ workspaceName }: { workspaceName?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-foreground-subtle">
      <span className="size-2 animate-pulse rounded-full bg-brand" />
      <span className="text-ui-base">
        Starting abacus{workspaceName ? ` in ${workspaceName}` : ""}…
      </span>
    </div>
  );
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

export function BrowserPoppedNotice({
  docked,
  onShow,
  onDock,
}: {
  docked: boolean;
  onShow: () => void;
  onDock: () => void;
}) {
  return (
    <aside
      className={cn(
        "flex flex-col items-center justify-center gap-3 bg-panel px-6 text-center",
        docked ? "min-w-0 flex-1" : "w-72 shrink-0 border-l",
      )}
      aria-label="Browser"
    >
      <SquareArrowOutUpRightIcon className="size-5 text-foreground-subtle" />
      <p className="text-ui-sm text-foreground-subtle">The browser is in a window of its own.</p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onShow}>
          Show it
        </Button>
        <Button variant="outline" size="sm" onClick={onDock}>
          Bring it back
        </Button>
      </div>
    </aside>
  );
}

export function DockDivider({
  label,
  resizing,
  onPointerDown,
}: {
  label: string;
  resizing: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      onPointerDown={onPointerDown}
      className={cn(
        "relative z-20 w-1 shrink-0 cursor-col-resize bg-border transition-colors hover:bg-brand/50",
        resizing && "bg-brand/60",
      )}
    />
  );
}

export function CodePaneHeader({
  explorerOpen,
  platform,
  canMoveLeft,
  canMoveRight,
  onToggleExplorer,
  onQuickOpen,
  onMoveLeft,
  onMoveRight,
  onClose,
  onDragStart,
  onDragEnd,
}: {
  explorerOpen: boolean;
  platform?: string;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onToggleExplorer: () => void;
  onQuickOpen: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onClose: () => void;
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="flex h-10 shrink-0 items-center gap-1 border-b px-2 select-none"
    >
      <div className="flex cursor-grab items-center gap-1.5 text-ui-sm font-medium text-foreground active:cursor-grabbing">
        <GripVerticalIcon className="size-3.5 text-foreground-subtlest" />
        <Code2Icon className="size-3.5 text-brand" />
        <span>Code</span>
      </div>
      <div className="ml-1 flex items-center gap-0.5">
        <DockIconButton
          label={explorerOpen ? "Hide explorer" : "Show explorer"}
          active={explorerOpen}
          onClick={onToggleExplorer}
        >
          <PanelLeftIcon className="size-3.5" />
        </DockIconButton>
        <DockIconButton
          label={`Quick Open (${platform === "darwin" ? "⌘P" : "Ctrl+P"})`}
          onClick={onQuickOpen}
        >
          <SearchIcon className="size-3.5" />
        </DockIconButton>
      </div>
      <div className="min-w-0 flex-1" />
      <div className="flex items-center gap-0.5">
        <DockIconButton label="Move pane left" disabled={!canMoveLeft} onClick={onMoveLeft}>
          <ArrowLeftIcon className="size-3.5" />
        </DockIconButton>
        <DockIconButton label="Move pane right" disabled={!canMoveRight} onClick={onMoveRight}>
          <ArrowRightIcon className="size-3.5" />
        </DockIconButton>
        <DockIconButton label="Close code pane" onClick={onClose}>
          <XIcon className="size-3.5" />
        </DockIconButton>
      </div>
    </div>
  );
}

export function CodeEmptyState({
  unreadableName,
  platform,
}: {
  unreadableName: string | null;
  platform?: string;
}) {
  if (unreadableName) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-foreground-subtle">
        <p className="text-ui-base font-medium">{unreadableName}</p>
        <p className="text-ui-sm text-foreground-subtlest">
          Binary file or larger than 2 MB — cannot be opened in the text editor.
        </p>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-foreground-subtle">
      <Code2Icon className="size-7 text-foreground-subtlest" />
      <p className="text-ui-base font-medium">No file open</p>
      <p className="text-ui-sm text-foreground-subtlest">
        Select a file from the explorer or press{" "}
        <kbd className="rounded border bg-surface px-1.5 py-0.5 font-mono text-ui-xs">
          {platform === "darwin" ? "⌘P" : "Ctrl+P"}
        </kbd>{" "}
        to quick open.
      </p>
    </div>
  );
}

export function CodeTabsBar({
  tabs,
  activePath,
  onSelect,
  onClose,
}: {
  tabs: readonly { path: string; name: string; dirty: boolean }[];
  activePath: string | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
}) {
  if (tabs.length === 0) return null;
  return (
    <div
      className="flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto border-b bg-sidebar/50 px-1 scrollbar-hide"
      role="tablist"
    >
      {tabs.map((tab) => {
        const isActive = tab.path === activePath;
        return (
          <div
            key={tab.path}
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(tab.path)}
            title={tab.path}
            className={cn(
              "group/tab flex h-6 max-w-44 shrink-0 cursor-default items-center gap-1.5 rounded px-2 text-ui-xs text-foreground-subtle hover:bg-hover hover:text-foreground",
              isActive && "bg-panel font-medium text-foreground shadow-xs",
            )}
          >
            <span className="truncate">{tab.name}</span>
            {tab.dirty ? (
              <span className="text-[10px] leading-none text-brand" title="Unsaved changes">
                ●
              </span>
            ) : null}
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onClose(tab.path);
              }}
              className="shrink-0 rounded p-0.5 text-foreground-subtlest opacity-0 group-hover/tab:opacity-100 hover:bg-hover hover:text-foreground"
              aria-label={`Close ${tab.name}`}
            >
              <XIcon className="size-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function CodeStatusBar({
  saveError,
  path,
  languageLabel,
  cursor,
  tabAiEnabled,
  tabAiLoading,
  onToggleTabAi,
}: {
  saveError: string | null;
  path: string | null;
  languageLabel: string | null;
  cursor: { line: number; col: number } | null;
  tabAiEnabled: boolean;
  tabAiLoading: boolean;
  onToggleTabAi: () => void;
}) {
  return (
    <div className="flex h-6 shrink-0 items-center justify-between gap-2 border-t bg-sidebar/60 px-2.5 font-mono text-[11px] text-foreground-subtlest select-none">
      <div className="flex min-w-0 items-center gap-2">
        {saveError ? (
          <span className="truncate text-destructive">{saveError}</span>
        ) : path ? (
          <>
            <span className="truncate">{path}</span>
            {languageLabel ? (
              <span className="shrink-0 text-foreground-subtle">{languageLabel}</span>
            ) : null}
          </>
        ) : (
          <span>Ready</span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {cursor ? (
          <span>
            Ln {cursor.line}, Col {cursor.col}
          </span>
        ) : null}
        <button
          type="button"
          onClick={onToggleTabAi}
          className={cn(
            "flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-hover",
            tabAiEnabled ? "text-brand" : "text-foreground-subtlest",
          )}
          title="Toggle Cursor-style Tab AI inline autocomplete"
        >
          <SparklesIcon className={cn("size-3", tabAiLoading && "animate-pulse")} />
          <span>Tab AI: {tabAiEnabled ? "On" : "Off"}</span>
        </button>
      </div>
    </div>
  );
}
