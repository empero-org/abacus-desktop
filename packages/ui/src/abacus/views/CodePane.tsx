// VSCode/Cursor-style multi-tab code editor with collapsible file explorer,
// Quick Open (Cmd/Ctrl+P), selection context/comments (Cmd/Ctrl+L), and
// Cursor-style inline Tab AI ghost-text completion.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useCodeContext } from "../codeContext.js";
import { useColorSchemeChoice } from "../useColorScheme.js";
import { codeContextHighlightExtension, setContextRangesEffect } from "./codeContextExtension.js";
import { SelectionContextBar } from "./CodeContextStrip.js";
import { CodeEmptyState, CodePaneHeader, CodeStatusBar, CodeTabsBar } from "./DockChrome.js";
import { baseEditorExtensions, detectLanguage } from "./editorTheme.js";
import { FileTree } from "./FileTree.js";
import { inlineCompletionExtension } from "./inlineCompletion.js";
import { QuickOpenDialog } from "./QuickOpenDialog.js";

const TAB_AI_KEY = "abacus.tabAiEnabled";

interface OpenTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  language: string;
  languageLabel: string;
  mtimeMs: number;
  unreadable?: boolean;
}

interface SelectionInfo {
  startLine: number;
  endLine: number;
  code: string;
}

function readTabAiPref(): boolean {
  try {
    const raw = localStorage.getItem(TAB_AI_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

function baseName(relPath: string): string {
  const slash = relPath.lastIndexOf("/");
  return slash >= 0 ? relPath.slice(slash + 1) : relPath;
}

function isDarkDocument(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}

export function CodePane({
  workspace,
  platform,
  onClose,
  canMoveLeft,
  canMoveRight,
  onMoveLeft,
  onMoveRight,
  onDragStart,
  onDragEnd,
}: {
  workspace: string;
  platform?: string;
  onClose: () => void;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
}) {
  const editor = window.abacus?.editor;
  const scheme = useColorSchemeChoice();
  const contextItems = useCodeContext((state) => state.items);
  const addCodeContext = useCodeContext((state) => state.addCodeContext);
  const focusTarget = useCodeContext((state) => state.focusTarget);
  const clearFocusTarget = useCodeContext((state) => state.clearFocusTarget);

  const [dark, setDark] = useState(isDarkDocument);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [commenting, setCommenting] = useState(false);
  const [tabAiEnabled, setTabAiEnabled] = useState(readTabAiPref);
  const [tabAiLoading, setTabAiLoading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [allFiles, setAllFiles] = useState<string[]>([]);

  const editorHostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const tabAiRef = useRef(tabAiEnabled);
  tabAiRef.current = tabAiEnabled;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  useEffect(() => {
    setDark(isDarkDocument());
    const observer = new MutationObserver(() => setDark(isDarkDocument()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [scheme]);

  useEffect(() => {
    try {
      localStorage.setItem(TAB_AI_KEY, String(tabAiEnabled));
    } catch {
      // Ignore storage failures.
    }
  }, [tabAiEnabled]);

  useEffect(() => {
    setTabs([]);
    setActivePath(null);
    setSelection(null);
    setCommenting(false);
    setSaveError(null);
    setQuickOpen(false);
  }, [workspace]);

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.path === activePath) ?? null,
    [tabs, activePath],
  );
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const openFile = useCallback(
    async (relPath: string) => {
      if (!editor) return;
      if (tabs.some((tab) => tab.path === relPath)) {
        setActivePath(relPath);
        return;
      }
      setSaveError(null);
      try {
        const result = await editor.readFile(workspace, relPath);
        const lang = detectLanguage(relPath);
        const nextTab: OpenTab = result
          ? {
              path: result.path,
              name: baseName(result.path),
              content: result.content,
              savedContent: result.content,
              language: lang.id,
              languageLabel: lang.label,
              mtimeMs: result.mtimeMs,
            }
          : {
              path: relPath,
              name: baseName(relPath),
              content: "",
              savedContent: "",
              language: lang.id,
              languageLabel: lang.label,
              mtimeMs: 0,
              unreadable: true,
            };
        setTabs((prev) => (prev.some((t) => t.path === nextTab.path) ? prev : [...prev, nextTab]));
        setActivePath(nextTab.path);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Could not open file");
      }
    },
    [editor, tabs, workspace],
  );

  const closeTab = useCallback((relPath: string) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.path === relPath);
      if (idx === -1) return prev;
      const next = prev.filter((t) => t.path !== relPath);
      setActivePath((current) =>
        current !== relPath ? current : (next[Math.min(idx, next.length - 1)]?.path ?? null),
      );
      return next;
    });
  }, []);

  const saveActive = useCallback(async () => {
    const tab = activeTabRef.current;
    if (!tab || tab.unreadable || !editor) return;
    try {
      setSaveError(null);
      const { mtimeMs } = await editor.writeFile(workspace, tab.path, tab.content);
      setTabs((prev) =>
        prev.map((item) =>
          item.path === tab.path ? { ...item, savedContent: tab.content, mtimeMs } : item,
        ),
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save file");
    }
  }, [editor, workspace]);

  const openQuickOpen = useCallback(async () => {
    setQuickOpen(true);
    if (!editor) return;
    setAllFiles(await editor.listFiles(workspace).catch(() => []));
  }, [editor, workspace]);

  const attachSelection = useCallback(
    (comment?: string) => {
      const tab = activeTabRef.current;
      const sel = selectionRef.current;
      if (!tab || !sel) return;
      addCodeContext({
        path: tab.path,
        startLine: sel.startLine,
        endLine: sel.endLine,
        code: sel.code,
        comment,
      });
      setCommenting(false);
    },
    [addCodeContext],
  );

  // Cmd/Ctrl+S save, Cmd/Ctrl+P Quick Open, Cmd/Ctrl+L Add to chat, Cmd/Ctrl+Shift+L Add comment.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod =
        platform === "darwin" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (!mod || event.altKey) return;
      const key = event.key.toLowerCase();
      if (!event.shiftKey && key === "s" && activeTabRef.current) {
        event.preventDefault();
        void saveActive();
      } else if (!event.shiftKey && key === "p") {
        event.preventDefault();
        void openQuickOpen();
      } else if (key === "l" && selectionRef.current && activeTabRef.current) {
        event.preventDefault();
        if (event.shiftKey) setCommenting(true);
        else attachSelection();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [platform, saveActive, openQuickOpen, attachSelection]);

  // Jump to file & line when a Composer context chip is clicked.
  useEffect(() => {
    if (!focusTarget) return;
    if (activePath !== focusTarget.path) {
      void openFile(focusTarget.path);
      return;
    }
    const view = viewRef.current;
    if (!view) return;
    const lineNum = Math.max(1, Math.min(focusTarget.line, view.state.doc.lines));
    const line = view.state.doc.line(lineNum);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    view.focus();
    clearFocusTarget();
  }, [focusTarget, activePath, openFile, clearFocusTarget]);

  const activeTabKey = activeTab && !activeTab.unreadable ? activeTab.path : null;
  useEffect(() => {
    const host = editorHostRef.current;
    const tab = activeTabRef.current;
    if (!host || !activeTabKey || !tab || tab.unreadable) return;

    const lang = detectLanguage(tab.path);
    const extensions: Extension[] = [
      ...baseEditorExtensions(dark),
      codeContextHighlightExtension(),
      inlineCompletionExtension({
        enabled: () => tabAiRef.current,
        getFileMeta: () => ({
          path: activeTabRef.current?.path ?? tab.path,
          language: activeTabRef.current?.language ?? lang.id,
        }),
        requestCompletion: async (req) => {
          const res = await window.abacus?.request<{ completion?: string }>("code/complete", req);
          return typeof res?.completion === "string" ? res.completion : "";
        },
        onLoadingChange: setTabAiLoading,
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const nextContent = update.state.doc.toString();
          setTabs((prev) =>
            prev.map((item) => (item.path === tab.path ? { ...item, content: nextContent } : item)),
          );
        }
        if (update.selectionSet || update.docChanged) {
          const main = update.state.selection.main;
          const headLine = update.state.doc.lineAt(main.head);
          setCursor({ line: headLine.number, col: main.head - headLine.from + 1 });
          if (!main.empty) {
            const startLine = update.state.doc.lineAt(main.from).number;
            const endPos = main.to > main.from ? main.to - 1 : main.to;
            const endLine = update.state.doc.lineAt(endPos).number;
            const fromOffset = update.state.doc.line(startLine).from;
            const toOffset = update.state.doc.line(endLine).to;
            setSelection({
              startLine,
              endLine,
              code: update.state.doc.sliceString(fromOffset, toOffset),
            });
          } else {
            setSelection(null);
            setCommenting(false);
          }
        }
      }),
    ];
    if (lang.extension) extensions.push(lang.extension);

    const view = new EditorView({
      state: EditorState.create({ doc: tab.content, extensions }),
      parent: host,
    });
    viewRef.current = view;
    setCursor({ line: 1, col: 1 });
    setSelection(null);
    setCommenting(false);
    return () => {
      view.destroy();
      viewRef.current = null;
      setTabAiLoading(false);
    };
  }, [activeTabKey, dark]);

  // Sync line-highlight decorations for queued context/annotations in the active file.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTabKey) return;
    const ranges = contextItems
      .filter((item) => item.path === activeTabKey)
      .map((item) => ({
        id: item.id,
        startLine: item.startLine,
        endLine: item.endLine,
        hasComment: Boolean(item.comment),
      }));
    view.dispatch({ effects: setContextRangesEffect.of(ranges) });
  }, [contextItems, activeTabKey]);

  const tabBarItems = useMemo(
    () =>
      tabs.map((t) => ({
        path: t.path,
        name: t.name,
        dirty: !t.unreadable && t.content !== t.savedContent,
      })),
    [tabs],
  );

  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-panel" aria-label="Code">
      <CodePaneHeader
        explorerOpen={explorerOpen}
        platform={platform}
        canMoveLeft={canMoveLeft}
        canMoveRight={canMoveRight}
        onToggleExplorer={() => setExplorerOpen((open) => !open)}
        onQuickOpen={() => void openQuickOpen()}
        onMoveLeft={onMoveLeft}
        onMoveRight={onMoveRight}
        onClose={onClose}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />

      <div className="flex min-h-0 flex-1">
        {explorerOpen ? (
          <FileTree workspace={workspace} activePath={activePath} onOpenFile={openFile} />
        ) : null}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <CodeTabsBar
            tabs={tabBarItems}
            activePath={activePath}
            onSelect={setActivePath}
            onClose={closeTab}
          />
          {selection && activeTab && !activeTab.unreadable ? (
            <SelectionContextBar
              startLine={selection.startLine}
              endLine={selection.endLine}
              platform={platform}
              commenting={commenting}
              onStartComment={() => setCommenting(true)}
              onCancelComment={() => setCommenting(false)}
              onAddToChat={() => attachSelection()}
              onSubmitComment={(comment) => attachSelection(comment)}
            />
          ) : null}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            {activeTab && !activeTab.unreadable ? (
              <div ref={editorHostRef} className="h-full w-full" />
            ) : (
              <CodeEmptyState
                unreadableName={activeTab?.unreadable ? activeTab.name : null}
                platform={platform}
              />
            )}
          </div>
          <CodeStatusBar
            saveError={saveError}
            path={activeTab?.path ?? null}
            languageLabel={activeTab?.languageLabel ?? null}
            cursor={activeTab && !activeTab.unreadable ? cursor : null}
            tabAiEnabled={tabAiEnabled}
            tabAiLoading={tabAiLoading}
            onToggleTabAi={() => setTabAiEnabled((on) => !on)}
          />
        </div>
      </div>

      {quickOpen ? (
        <QuickOpenDialog
          files={allFiles}
          onSelect={(file) => void openFile(file)}
          onClose={() => setQuickOpen(false)}
        />
      ) : null}
    </section>
  );
}
