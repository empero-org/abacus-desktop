import { describe, expect, it, vi } from "vitest";
import type { ReasoningEffort } from "./protocol.js";
import type { AbacusState } from "./state.js";
import { findModel, nextEffort, runWindowCommand } from "./windowCommands.js";

function fakeState() {
  return {
    thread: { mode: "auto" },
    models: [
      { id: "kojo/kojo", provider: "kojo", model: "kojo" },
      { id: "llama/qwen-3-4b", provider: "llama", model: "qwen-3-4b" },
    ],
    favorites: ["kojo/kojo"],
    recentModels: ["llama/qwen-3-4b"],
    capabilities: { fork: true },
    newThread: vi.fn(async () => {}),
    forkThread: vi.fn(async () => {}),
    setView: vi.fn(),
    openModelSwitcher: vi.fn(),
    compact: vi.fn(async () => {}),
    setMode: vi.fn(async () => {}),
    setReasoningEffort: vi.fn(async () => {}),
    selectModel: vi.fn(async () => {}),
    renameThread: vi.fn(async () => {}),
    runCommand: vi.fn(async () => {}),
    notify: vi.fn(),
  } as unknown as AbacusState & Record<string, ReturnType<typeof vi.fn>>;
}

describe("window commands", () => {
  it("carries out the window's commands with their arguments", async () => {
    const state = fakeState();
    expect(await runWindowCommand(state, "mode", "YOLO")).toBe(true);
    expect(state.setMode).toHaveBeenCalledWith("yolo");
    await runWindowCommand(state, "effort", "auto");
    expect(state.setReasoningEffort).toHaveBeenCalledWith(null);
    await runWindowCommand(state, "model", "");
    expect(state.openModelSwitcher).toHaveBeenCalledWith(null);
    await runWindowCommand(state, "model", "qwen-3-4b");
    expect(state.selectModel).toHaveBeenCalledWith("llama/qwen-3-4b");
    await runWindowCommand(state, "profile", "kojo/kojo");
    expect(state.selectModel).toHaveBeenCalledWith("kojo/kojo");
    expect(await runWindowCommand(state, "fork", "")).toBe(true);
    expect(state.forkThread).toHaveBeenCalledWith();
  });

  it("has the app server run the terminal's text commands, by any of their names", async () => {
    const state = fakeState();
    expect(await runWindowCommand(state, "memory", "forget m2")).toBe(true);
    expect(state.runCommand).toHaveBeenLastCalledWith("memory", "forget m2");
    await runWindowCommand(state, "skills", "");
    expect(state.runCommand).toHaveBeenLastCalledWith("tools", "");
    await runWindowCommand(state, "goal", "ship the parser");
    expect(state.runCommand).toHaveBeenLastCalledWith("goal", "ship the parser");
    // `/steer` is the composer's, and skills are the app server's prompts.
    expect(await runWindowCommand(state, "steer", "look at tests")).toBe(false);
    expect(await runWindowCommand(state, "review", "")).toBe(false);
  });

  it("explains a bad mode argument instead of guessing, and passes custom model refs through", async () => {
    const state = fakeState();
    expect(await runWindowCommand(state, "mode", "plan")).toBe(true);
    expect(state.setMode).not.toHaveBeenCalled();
    expect(state.notify).toHaveBeenCalledWith("Choose a mode: auto, yolo.", "warning");
    await runWindowCommand(state, "model", "openrouter/anthropic/claude-opus-4");
    expect(state.selectModel).toHaveBeenCalledWith("openrouter/anthropic/claude-opus-4");
  });

  it("finds a model by full provider/model or by unique bare model id", () => {
    const state = fakeState();
    expect(findModel(state, "KOJO/KOJO")).toBe("kojo/kojo");
    expect(findModel(state, "qwen-3-4b")).toBe("llama/qwen-3-4b");
    expect(findModel(state, "llama/other")).toBeNull();
  });

  it("leaves skills, plugin commands and /btw to the app server", async () => {
    const state = fakeState();
    expect(await runWindowCommand(state, "review", "the parser")).toBe(false);
    expect(await runWindowCommand(state, "btw", "also tests")).toBe(false);
  });
});

describe("Ctrl+T", () => {
  it("steps default, low, medium, high and back to default", () => {
    const seen: (ReasoningEffort | null)[] = [];
    let effort: ReasoningEffort | null = null;
    for (let press = 0; press < 4; press++) {
      effort = nextEffort(effort);
      seen.push(effort);
    }
    expect(seen).toEqual(["low", "medium", "high", null]);
  });

  it("brings a level off the ladder back onto it", () => {
    expect(nextEffort("minimal")).toBe("low");
    expect(nextEffort("xhigh")).toBe(null);
    expect(nextEffort("max")).toBe(null);
  });
});
