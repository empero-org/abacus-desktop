import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AFTERWARDS_MS, PetMood, type Mood } from "./petMood.js";

const note = (method: string, params: unknown = {}) =>
  ({ kind: "notification", method, params }) as never;
const ask = (id: number, method: string) => ({ kind: "request", id, method, params: {} }) as never;

describe("the pet's mood", () => {
  let seen: Mood[];
  let mood: PetMood;
  beforeEach(() => {
    vi.useFakeTimers();
    seen = [];
    mood = new PetMood((next) => seen.push(next));
  });
  afterEach(() => vi.useRealTimers());

  it("follows a turn from start to a moment after its end", () => {
    mood.hear(1, note("turn/started"));
    mood.hear(1, note("item/started"));
    mood.hear(1, note("turn/completed", { status: "completed" }));
    vi.advanceTimersByTime(AFTERWARDS_MS);
    expect(seen).toEqual(["working", "done", "idle"]);
  });

  it("shows a thread that waits for the person over one that works", () => {
    mood.hear(1, note("turn/started"));
    mood.hear(2, note("turn/started"));
    mood.hear(2, ask(7, "item/commandExecution/requestApproval"));
    // The browser's own tools are answered by the app.
    mood.hear(1, ask(8, "tool/call"));
    expect(mood.mood).toBe("waiting");
    mood.answered(2, 7);
    expect(mood.mood).toBe("working");
    mood.gone(1);
    mood.gone(2);
    expect(mood.mood).toBe("idle");
  });

  it("does not celebrate a turn its goal carries on from, or one that was stopped", () => {
    mood.hear(1, note("turn/started"));
    mood.hear(1, note("turn/completed", { status: "completed", continues: true }));
    mood.hear(1, note("turn/started"));
    mood.hear(1, note("turn/completed", { status: "interrupted" }));
    expect(seen).toEqual(["working", "idle", "working", "idle"]);
    mood.hear(1, note("turn/completed", { status: "failed" }));
    expect(mood.mood).toBe("failed");
  });

  it("clears a prior done celebration when a new turn starts and stops emitting on dispose", () => {
    mood.hear(1, note("turn/started"));
    mood.hear(1, note("turn/completed", { status: "completed" }));
    expect(mood.mood).toBe("done");
    mood.hear(1, note("turn/started"));
    mood.hear(1, note("turn/completed", { status: "interrupted" }));
    expect(mood.mood).toBe("idle");

    mood.hear(1, note("turn/completed", { status: "completed" }));
    mood.dispose();
    vi.advanceTimersByTime(AFTERWARDS_MS * 2);
    expect(seen).toEqual(["working", "done", "working", "idle", "done"]);
  });
});
