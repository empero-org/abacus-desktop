// What a turn edited: its own diff in the changes pane, taking it back, and
// going back to before it.

import type { AbacusBridge } from "./bridge.js";
import type { Item } from "./protocol.js";
import type { AbacusState } from "./state.js";

export type Edits = Extract<Item, { type: "fileEdits" }>;

/** `a.txt`, or `3 files`. */
const named = (files: string[]) => (files.length === 1 ? files[0] : `${files.length} files`);

type Get = () => AbacusState;
type Set = (partial: Partial<AbacusState>) => void;

/** Turns after `item` whose edits still stand: going back to before it undoes them too. */
export function laterEdits(items: readonly Item[], item: Edits): number {
  const at = items.findIndex(
    (one) => one.type === "fileEdits" && one.checkpoint === item.checkpoint,
  );
  return items.slice(at + 1).filter((one) => one.type === "fileEdits" && !one.undone).length;
}

export function editActions(
  bridge: AbacusBridge,
  get: Get,
  set: Set,
  errorMessage: (error: unknown) => string,
): Pick<AbacusState, "showChanges" | "readDiff" | "undoEdits" | "rollBack"> {
  return {
    showChanges(checkpoint) {
      set({ turnChanges: checkpoint });
    },

    async readDiff(checkpoint) {
      const params = checkpoint ? { checkpoint } : {};
      const { diff } = await bridge.request<{ diff: string }>("thread/diff/read", params);
      return diff;
    },

    async undoEdits(checkpoint) {
      try {
        const { files } = await bridge.request<{ files: string[] }>("turn/undo", { checkpoint });
        get().notify(`Undid the edits to ${named(files)}.`, "info");
        return true;
      } catch (error) {
        get().notify(`Could not undo: ${errorMessage(error)}`, "error");
        return false;
      }
    },

    async rollBack(checkpoint, options = {}) {
      try {
        const answer = await bridge.request<{
          changed?: string[];
          files?: string[];
          saved?: string | null;
        }>("checkpoints/rollback", { checkpoint, ...options });
        if (answer.changed) return { changed: answer.changed };
        const files = answer.files ?? [];
        get().notify(`Put back ${named(files)}.`, "info");
        return { files, saved: answer.saved ?? null };
      } catch (error) {
        get().notify(`Could not roll back: ${errorMessage(error)}`, "error");
        return null;
      }
    },
  };
}
