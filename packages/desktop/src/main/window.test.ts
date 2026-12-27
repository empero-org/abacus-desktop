import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  pageGone,
  pageNotLoaded,
  readWindowColors,
  SHOW_ANYWAY_MS,
  showWhenDrawn,
  windowColors,
} from "./window.js";

function fakeWindow() {
  const events = new EventEmitter();
  const window = {
    visible: false,
    destroyed: false,
    shown: 0,
    once(name: string, listener: () => void) {
      events.once(name, listener);
      return window;
    },
    isDestroyed: () => window.destroyed,
    isVisible: () => window.visible,
    show() {
      window.shown += 1;
      window.visible = true;
    },
    draw: () => events.emit("ready-to-show"),
  };
  return window;
}

describe("showing a window", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows once the page has drawn, and only once", () => {
    const window = fakeWindow();
    showWhenDrawn(window as never);
    expect(window.shown).toBe(0);
    window.draw();
    expect(window.shown).toBe(1);
    vi.advanceTimersByTime(SHOW_ANYWAY_MS);
    expect(window.shown).toBe(1);
  });

  it("shows anyway when the page never draws", () => {
    const window = fakeWindow();
    showWhenDrawn(window as never);
    vi.advanceTimersByTime(SHOW_ANYWAY_MS - 1);
    expect(window.shown).toBe(0);
    vi.advanceTimersByTime(1);
    expect(window.shown).toBe(1);
  });

  it("does not show a window closed while it waited", () => {
    const window = fakeWindow();
    showWhenDrawn(window as never);
    window.destroyed = true;
    vi.advanceTimersByTime(SHOW_ANYWAY_MS);
    expect(window.shown).toBe(0);
  });
});

describe("a page that failed", () => {
  it("says so when its process crashed or was killed, not when it ended normally", () => {
    expect(pageGone({ reason: "crashed", exitCode: -1073741819 })).toBe(
      "Its page stopped (crashed, exit code -1073741819).",
    );
    expect(pageGone({ reason: "killed", exitCode: 1 })).not.toBeNull();
    expect(pageGone({ reason: "clean-exit", exitCode: 0 })).toBeNull();
  });

  it("says so when the window's page did not load, not for a frame or a replaced load", () => {
    expect(pageNotLoaded(-6, "ERR_FILE_NOT_FOUND", true)).toBe(
      "Its page did not load (ERR_FILE_NOT_FOUND -6).",
    );
    expect(pageNotLoaded(-6, "ERR_FILE_NOT_FOUND", false)).toBeNull();
    expect(pageNotLoaded(-3, "ERR_ABORTED", true)).toBeNull();
  });
});

describe("the window's own colours", () => {
  it("are taken only when they are colours", () => {
    const colors = { background: "#ffffff", symbols: "#1f1f1f" };
    expect(windowColors({ ...colors, clear: true })).toEqual(colors);
    for (const value of [null, 7, {}, { background: "red", symbols: "#000000" }]) {
      expect(windowColors(value)).toBeNull();
    }
    expect(readWindowColors("/nowhere/window-colors.json").background).toBe("#0e0b14");
  });
});
