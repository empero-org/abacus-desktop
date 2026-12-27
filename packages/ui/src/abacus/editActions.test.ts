import { describe, expect, it, vi } from "vitest";
import type { AbacusBridge } from "./bridge.js";
import { editActions, laterEdits, type Edits } from "./editActions.js";
import type { Item } from "./protocol.js";
import type { AbacusState } from "./state.js";

describe("rollBack", () => {
  const notify = vi.fn();
  const actions = (request: () => Promise<unknown>) => {
    const asked = vi.fn(request);
    const bridge = { request: asked } as unknown as AbacusBridge;
    const get = () => ({ notify }) as unknown as AbacusState;
    return { asked, ...editActions(bridge, get, vi.fn(), String) };
  };

  it("says what came back, and where what was there is kept", async () => {
    const { rollBack, asked } = actions(async () => ({
      files: ["a.ts"],
      undone: ["1"],
      saved: "9",
    }));
    expect(await rollBack("1", { file: "a.ts", force: true })).toEqual({
      files: ["a.ts"],
      saved: "9",
    });
    expect(asked).toHaveBeenCalledWith("checkpoints/rollback", {
      checkpoint: "1",
      file: "a.ts",
      force: true,
    });
    expect(notify).toHaveBeenLastCalledWith("Put back a.ts.", "info");
  });

  it("hands back the files something else changed, and says nothing was done", async () => {
    notify.mockClear();
    const { rollBack } = actions(async () => ({ changed: ["a.ts"] }));
    expect(await rollBack("1")).toEqual({ changed: ["a.ts"] });
    expect(notify).not.toHaveBeenCalled();
  });

  it("is null when it could not be", async () => {
    const { rollBack } = actions(async () => {
      throw "no such checkpoint";
    });
    expect(await rollBack("1")).toBeNull();
    expect(notify).toHaveBeenLastCalledWith("Could not roll back: no such checkpoint", "error");
  });
});

describe("laterEdits", () => {
  const edits = (checkpoint: string, undone = false) =>
    ({ id: checkpoint, type: "fileEdits", checkpoint, files: [], undone }) as Edits;
  const said = { id: "a", type: "agentMessage", text: "Done." } as Item;

  it("counts the turns after it whose edits still stand", () => {
    const [first, second, third] = [edits("1"), edits("2", true), edits("3")];
    const items = [first, said, second, said, third, said];
    expect(laterEdits(items, first)).toBe(1);
    expect(laterEdits(items, third)).toBe(0);
  });
});
