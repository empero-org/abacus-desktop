// UI strips for code selection actions (inside CodePane) and queued context
// chips (above the chat Composer).

import { useEffect, useRef, useState } from "react";
import { Code2Icon, MessageSquarePlusIcon, PlusIcon, XIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { formatLineRange, useCodeContext, type CodeContextItem } from "../codeContext.js";

function fileName(relPath: string): string {
  const slash = relPath.lastIndexOf("/");
  return slash >= 0 ? relPath.slice(slash + 1) : relPath;
}

/** Floating/contextual bar shown in CodePane when lines are selected. */
export function SelectionContextBar({
  startLine,
  endLine,
  platform,
  commenting,
  onStartComment,
  onCancelComment,
  onAddToChat,
  onSubmitComment,
}: {
  startLine: number;
  endLine: number;
  platform?: string;
  commenting: boolean;
  onStartComment: () => void;
  onCancelComment: () => void;
  onAddToChat: () => void;
  onSubmitComment: (comment: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commenting) {
      setDraft("");
      inputRef.current?.focus();
    }
  }, [commenting, startLine, endLine]);

  const mod = platform === "darwin" ? "⌘" : "Ctrl+";

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b bg-sidebar/90 px-2.5 py-1.5 text-ui-xs">
      <span className="rounded bg-selected px-1.5 py-0.5 font-mono text-[11px] font-medium text-brand">
        {formatLineRange(startLine, endLine)}
      </span>
      {commenting ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmitComment(draft);
            setDraft("");
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5"
        >
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onCancelComment();
              }
            }}
            placeholder="Add a comment about these lines…"
            className="h-6 min-w-0 flex-1 rounded border border-brand/50 bg-input px-2 text-ui-xs text-foreground outline-none"
          />
          <button
            type="submit"
            className="shrink-0 rounded bg-brand px-2 py-0.5 text-ui-xs font-medium text-primary-foreground hover:opacity-90"
          >
            Attach
          </button>
          <button
            type="button"
            onClick={onCancelComment}
            className="shrink-0 rounded p-0.5 text-foreground-subtle hover:bg-hover hover:text-foreground"
            aria-label="Cancel comment"
          >
            <XIcon className="size-3.5" />
          </button>
        </form>
      ) : (
        <>
          <button
            type="button"
            onClick={onAddToChat}
            className="flex items-center gap-1 rounded border bg-panel px-2 py-0.5 text-foreground hover:bg-hover"
          >
            <PlusIcon className="size-3 text-brand" />
            <span>Add to chat</span>
            <kbd className="ml-0.5 font-mono text-[10px] text-foreground-subtlest">{mod}L</kbd>
          </button>
          <button
            type="button"
            onClick={onStartComment}
            className="flex items-center gap-1 rounded border bg-panel px-2 py-0.5 text-foreground hover:bg-hover"
          >
            <MessageSquarePlusIcon className="size-3 text-warning" />
            <span>Add comment</span>
            <kbd className="ml-0.5 font-mono text-[10px] text-foreground-subtlest">{mod}⇧L</kbd>
          </button>
        </>
      )}
    </div>
  );
}

/** Compact removable chips shown above the chat Composer textarea. */
export function CodeContextStrip({ items }: { items: readonly CodeContextItem[] }) {
  const remove = useCodeContext((state) => state.removeCodeContext);
  const focus = useCodeContext((state) => state.focusCodeLocation);

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5">
      {items.map((item) => (
        <div
          key={item.id}
          className={cn(
            "group flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-ui-xs",
            item.comment
              ? "border-warning/35 bg-warning/10 text-foreground"
              : "border-brand/30 bg-selected text-foreground",
          )}
        >
          <button
            type="button"
            onClick={() => focus(item.path, item.startLine)}
            className="flex min-w-0 items-center gap-1.5 text-left hover:underline"
            title={
              item.comment
                ? `${item.path}:${formatLineRange(item.startLine, item.endLine)} — ${item.comment}`
                : `${item.path}:${formatLineRange(item.startLine, item.endLine)}`
            }
          >
            <Code2Icon
              className={cn("size-3 shrink-0", item.comment ? "text-warning" : "text-brand")}
            />
            <span className="shrink-0 font-mono">
              {fileName(item.path)}:{formatLineRange(item.startLine, item.endLine)}
            </span>
            {item.comment ? (
              <span className="max-w-48 truncate text-foreground-subtle">— {item.comment}</span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => remove(item.id)}
            className="shrink-0 rounded p-0.5 text-foreground-subtlest hover:bg-hover hover:text-foreground"
            aria-label={`Remove ${fileName(item.path)} context`}
          >
            <XIcon className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
