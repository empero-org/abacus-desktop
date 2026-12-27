// What a turn changed through the file tools, where it ended: each file with
// the lines it gained and lost, the turn's own diff, and a way back to before
// it, for all of it or one file. Later turns' edits to those files go with it,
// which the button says. Files something else changed since are only written
// over when the person says so, and what was there can be put back.

import { useEffect, useState } from "react";
import { FileDiffIcon, HistoryIcon, Undo2Icon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { useAbacus } from "../context.js";
import { laterEdits, type Edits } from "../editActions.js";
import type { FileEdit } from "../protocol.js";

/** How long "Undo" waits for the second click that confirms it. */
const CONFIRM_MS = 4000;

export function TurnEdits({ item }: { item: Edits }) {
  const working = useAbacus((state) => Boolean(state.thread?.turnId));
  const showChanges = useAbacus((state) => state.showChanges);
  const undoEdits = useAbacus((state) => state.undoEdits);
  const rollBack = useAbacus((state) => state.rollBack);
  const checkpoints = useAbacus((state) => Boolean(state.capabilities.checkpoints));
  const later = useAbacus((state) =>
    checkpoints && state.thread ? laterEdits(state.thread.items, item) : 0,
  );
  const [confirming, setConfirming] = useState(false);
  const [undoing, setUndoing] = useState(false);
  /** Files put back one by one. */
  const [back, setBack] = useState<ReadonlySet<string>>(new Set());
  /** What stopped a rollback: files something else changed, and which file was asked for. */
  const [blocked, setBlocked] = useState<{ changed: string[]; file?: string } | null>(null);
  /** The checkpoint of what a forced rollback wrote over. */
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const added = item.files.reduce((sum, file) => sum + file.added, 0);
  const removed = item.files.reduce((sum, file) => sum + file.removed, 0);
  const count = `${item.files.length} ${item.files.length === 1 ? "file" : "files"}`;

  const goBack = async (file?: string, force?: boolean) => {
    setUndoing(true);
    setBlocked(null);
    const answer = await rollBack(item.checkpoint, { file, force });
    setUndoing(false);
    if (!answer) return;
    if ("changed" in answer) {
      setBlocked({ changed: answer.changed, file });
      return;
    }
    setSaved(answer.saved);
    if (file) setBack((files) => new Set(files).add(file));
  };
  const undo = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    if (checkpoints) return goBack();
    setUndoing(true);
    await undoEdits(item.checkpoint);
    setUndoing(false);
  };
  const restore = async (checkpoint: string) => {
    setUndoing(true);
    if (await rollBack(checkpoint)) {
      setSaved(null);
      setBack(new Set());
    }
    setUndoing(false);
  };
  const label = later > 0 ? "Roll back to here" : "Undo";
  const question =
    later === 0
      ? "Undo these edits?"
      : later === 1
        ? "Undo this and the later turn's edits?"
        : `Undo this and ${later} later turns' edits?`;
  const BackIcon = later > 0 ? HistoryIcon : Undo2Icon;

  return (
    <div className="overflow-hidden rounded-xl border bg-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
        {/* Wide enough to read: in a narrow pane the buttons go below instead. */}
        <span className="flex min-w-0 flex-1 basis-44 items-baseline gap-2">
          <span className="truncate text-ui-base text-foreground">
            {item.undone ? "Edits undone" : `Edited ${count}`}
          </span>
          {item.undone ? null : (
            <span className="shrink-0 font-mono text-ui-sm">
              <span className="text-diff-added">+{added}</span>{" "}
              <span className="text-diff-removed">−{removed}</span>
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {item.undone ? null : (
            <button
              type="button"
              onClick={() => void undo()}
              disabled={working || undoing}
              title={
                working
                  ? "Wait for the turn to end"
                  : later > 0
                    ? "Put your files back to how they were before this turn"
                    : undefined
              }
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2 py-1 text-ui-sm hover:bg-hover disabled:opacity-50",
                confirming
                  ? "text-destructive hover:text-destructive"
                  : "text-foreground-subtle hover:text-foreground",
              )}
            >
              {confirming ? question : label}
              <BackIcon className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => showChanges(item.checkpoint)}
            className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-ui-sm text-foreground-subtle hover:bg-hover hover:text-foreground"
          >
            <FileDiffIcon className="size-3.5" />
            View changes
          </button>
        </span>
      </div>
      <ul className="border-t py-1">
        {item.files.map((file) => (
          <EditedFile
            key={file.path}
            file={file}
            undone={Boolean(item.undone) || back.has(file.path)}
            onUndo={
              // One file of one is the button above.
              checkpoints && !working && !undoing && item.files.length > 1
                ? () => void goBack(file.path)
                : undefined
            }
          />
        ))}
      </ul>
      {blocked ? (
        <Ask
          says={`${blocked.changed.join(", ")} changed since, by something other than these edits.`}
          act="Roll back anyway"
          onAct={() => void goBack(blocked.file, true)}
          onDismiss={() => setBlocked(null)}
        />
      ) : saved ? (
        <Ask
          says="What was there before is kept."
          act="Put it back"
          onAct={() => void restore(saved)}
          onDismiss={() => setSaved(null)}
        />
      ) : null}
    </div>
  );
}

/** A line under the files that wants a decision. */
function Ask({
  says,
  act,
  onAct,
  onDismiss,
}: {
  says: string;
  act: string;
  onAct: () => void;
  onDismiss: () => void;
}) {
  const button = "rounded-md px-2 py-1 hover:bg-hover hover:text-foreground";
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-ui-sm text-foreground-subtle"
      role="status"
    >
      <span className="min-w-0 flex-1 basis-44 break-words">{says}</span>
      <span className="flex shrink-0 gap-1">
        <button type="button" onClick={onDismiss} className={button}>
          Leave it
        </button>
        <button type="button" onClick={onAct} className={cn(button, "border text-foreground")}>
          {act}
        </button>
      </span>
    </div>
  );
}

function EditedFile({
  file,
  undone,
  onUndo,
}: {
  file: FileEdit;
  undone: boolean;
  onUndo?: () => void;
}) {
  const slash = file.path.lastIndexOf("/");
  const note = file.status === "added" ? "new" : file.status === "deleted" ? "deleted" : null;
  return (
    <li
      className={cn(
        "group flex items-center gap-2 px-3 py-0.5 font-mono text-ui-sm",
        undone && "line-through opacity-60",
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        <span className="text-foreground-subtlest">{file.path.slice(0, slash + 1)}</span>
        <span className="text-foreground">{file.path.slice(slash + 1)}</span>
        {note ? <span className="ml-2 font-sans text-foreground-subtlest">{note}</span> : null}
      </span>
      {onUndo && !undone ? (
        <button
          type="button"
          onClick={onUndo}
          aria-label={`Put ${file.path} back to before this turn`}
          title="Put this file back to before this turn"
          className="shrink-0 rounded p-0.5 text-foreground-subtlest opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
        >
          <Undo2Icon className="size-3.5" />
        </button>
      ) : null}
      {file.binary ? (
        <span className="shrink-0 font-sans text-foreground-subtlest">binary</span>
      ) : (
        <>
          <span className="shrink-0 text-diff-added">+{file.added}</span>
          <span className="shrink-0 text-diff-removed">−{file.removed}</span>
        </>
      )}
    </li>
  );
}
