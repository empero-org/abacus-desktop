// Cmd/Ctrl+P Quick Open modal for jumping to any file in the workspace.

import { useEffect, useMemo, useRef, useState } from "react";
import { SearchIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";

export function QuickOpenDialog({
  files,
  onSelect,
  onClose,
}: {
  files: string[];
  onSelect: (relPath: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files.slice(0, 60);
    return files.filter((file) => file.toLowerCase().includes(q)).slice(0, 60);
  }, [files, query]);

  return (
    <div
      className="absolute inset-0 z-30 flex items-start justify-center bg-black/30 pt-12"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-lg border border-popover-border bg-popover shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <SearchIcon className="size-4 text-foreground-subtlest" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onClose();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setSelectedIdx((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (event.key === "Enter" && filtered[selectedIdx]) {
                event.preventDefault();
                onSelect(filtered[selectedIdx]);
                onClose();
              }
            }}
            placeholder="Go to file…"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-ui-sm text-foreground outline-none placeholder:text-foreground-subtlest"
          />
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-4 text-center text-ui-xs text-foreground-subtlest">
              No matching files
            </div>
          ) : (
            filtered.map((file, idx) => (
              <button
                key={file}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  onSelect(file);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-ui-xs text-foreground-subtle",
                  idx === selectedIdx && "bg-selected text-foreground",
                )}
              >
                <span className="truncate">{file}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
