// Collapsible workspace file explorer for the built-in code editor.
// Lazily loads folder contents through the workspace-confined editor bridge.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FileCodeIcon,
  FileIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  RefreshCwIcon,
} from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import type { EditorDirEntry } from "../bridge.js";

const CODE_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".rs",
  ".py",
  ".go",
  ".c",
  ".cpp",
  ".h",
  ".java",
  ".css",
  ".scss",
  ".html",
  ".json",
]);

function iconForFile(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  if (CODE_EXTS.has(ext)) return FileCodeIcon;
  if (ext === ".md" || ext === ".txt" || ext === ".yml" || ext === ".yaml" || ext === ".toml") {
    return FileTextIcon;
  }
  return FileIcon;
}

export function FileTree({
  workspace,
  activePath,
  onOpenFile,
}: {
  workspace: string;
  activePath: string | null;
  onOpenFile: (relPath: string) => void;
}) {
  const editor = window.abacus?.editor;
  const [entriesByDir, setEntriesByDir] = useState<Record<string, EditorDirEntry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([""]));
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadDir = useCallback(
    async (relDir: string) => {
      if (!editor) return;
      try {
        const items = await editor.listDir(workspace, relDir);
        setEntriesByDir((prev) => ({ ...prev, [relDir]: items }));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read folder");
      }
    },
    [editor, workspace],
  );

  const refresh = useCallback(async () => {
    if (!editor) return;
    setLoading(true);
    setError(null);
    try {
      const dirs = Array.from(expanded);
      const loaded = await Promise.all(
        dirs.map(async (dir) => [dir, await editor.listDir(workspace, dir)] as const),
      );
      setEntriesByDir(Object.fromEntries(loaded));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh files");
    } finally {
      setLoading(false);
    }
  }, [editor, workspace, expanded]);

  // Reset and load root when workspace changes.
  useEffect(() => {
    setEntriesByDir({});
    setExpanded(new Set([""]));
    setError(null);
    void loadDir("");
  }, [workspace, loadDir]);

  useEffect(() => {
    if (creating) inputRef.current?.focus();
  }, [creating]);

  const toggleDir = (relDir: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(relDir)) {
        next.delete(relDir);
      } else {
        next.add(relDir);
        if (!entriesByDir[relDir]) void loadDir(relDir);
      }
      return next;
    });
  };

  const commitNewFile = async () => {
    const trimmed = newFilePath.trim().replace(/^\/+/, "");
    setCreating(false);
    setNewFilePath("");
    if (!trimmed || !editor) return;
    try {
      setError(null);
      await editor.createFile(workspace, trimmed);
      const slash = trimmed.lastIndexOf("/");
      const parent = slash >= 0 ? trimmed.slice(0, slash) : "";
      await loadDir(parent);
      if (parent) {
        setExpanded((prev) => new Set(prev).add(parent));
      }
      onOpenFile(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create file");
    }
  };

  const renderDir = (relDir: string, depth: number) => {
    const items = entriesByDir[relDir];
    if (!items) return null;
    return items.map((entry) => {
      const isOpen = entry.isDir && expanded.has(entry.path);
      const isActive = !entry.isDir && entry.path === activePath;
      const FileGlyph = entry.isDir
        ? isOpen
          ? FolderOpenIcon
          : FolderIcon
        : iconForFile(entry.name);
      return (
        <div key={entry.path}>
          <button
            type="button"
            onClick={() => (entry.isDir ? toggleDir(entry.path) : onOpenFile(entry.path))}
            className={cn(
              "flex h-7 w-full items-center gap-1.5 pr-2 text-left text-ui-sm text-foreground-subtle hover:bg-hover hover:text-foreground",
              isActive && "bg-selected font-medium text-foreground",
            )}
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
            title={entry.path}
          >
            {entry.isDir ? (
              isOpen ? (
                <ChevronDownIcon className="size-3.5 shrink-0 text-foreground-subtlest" />
              ) : (
                <ChevronRightIcon className="size-3.5 shrink-0 text-foreground-subtlest" />
              )
            ) : (
              <span className="size-3.5 shrink-0" />
            )}
            <FileGlyph
              className={cn(
                "size-3.5 shrink-0",
                entry.isDir ? "text-brand/80" : "text-foreground-subtlest",
              )}
            />
            <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          </button>
          {isOpen ? renderDir(entry.path, depth + 1) : null}
        </div>
      );
    });
  };

  return (
    <div className="flex h-full w-56 shrink-0 flex-col border-r bg-sidebar select-none">
      <div className="flex h-8 shrink-0 items-center justify-between border-b px-2.5">
        <span className="abacus-label">Explorer</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setNewFilePath("");
            }}
            className="rounded p-1 text-foreground-subtle hover:bg-hover hover:text-foreground"
            title="New file"
            aria-label="New file"
          >
            <FilePlusIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded p-1 text-foreground-subtle hover:bg-hover hover:text-foreground"
            title="Refresh explorer"
            aria-label="Refresh explorer"
          >
            <RefreshCwIcon className={cn("size-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {creating ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void commitNewFile();
          }}
          className="border-b px-2 py-1.5"
        >
          <input
            ref={inputRef}
            value={newFilePath}
            onChange={(event) => setNewFilePath(event.target.value)}
            onBlur={() => setCreating(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setCreating(false);
                setNewFilePath("");
              }
            }}
            placeholder="path/to/file.ts"
            spellCheck={false}
            className="h-6 w-full rounded border border-brand/50 bg-input px-2 font-mono text-ui-xs outline-none"
            aria-label="New file path"
          />
        </form>
      ) : null}

      {error ? (
        <div className="border-b bg-destructive/10 px-2.5 py-1.5 text-ui-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {entriesByDir[""]?.length === 0 ? (
          <div className="px-3 py-4 text-center text-ui-xs text-foreground-subtlest">
            Empty folder
          </div>
        ) : (
          renderDir("", 0)
        )}
      </div>
    </div>
  );
}
