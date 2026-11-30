import { beforeEach, describe, expect, it } from "vitest";
import {
  cycleDockOrder,
  DEFAULT_PANE_ORDER,
  DOCK_ORDER_KEY,
  loadDockOrder,
  movePane,
  normalizeOrder,
  reorderPane,
  resizeAdjacentWeights,
  saveDockOrder,
  visiblePanes,
} from "./dockLayout.js";

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
  };
}

describe("dockLayout", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: makeMemoryStorage(),
      configurable: true,
    });
  });

  it("normalizes invalid or partial orders safely", () => {
    expect(normalizeOrder(null)).toEqual([...DEFAULT_PANE_ORDER]);
    expect(normalizeOrder(["browser", "chat", "code"])).toEqual(["browser", "chat", "code"]);
    expect(normalizeOrder(["browser", "browser"])).toEqual(["browser", "chat", "code"]);
    expect(normalizeOrder(["bogus"])).toEqual(["chat", "code", "browser"]);
  });

  it("persists and reloads dock order from localStorage", () => {
    expect(loadDockOrder()).toEqual(["code", "chat", "browser"]);
    saveDockOrder(["chat", "code", "browser"]);
    expect(localStorage.getItem(DOCK_ORDER_KEY)).toBe(JSON.stringify(["chat", "code", "browser"]));
    expect(loadDockOrder()).toEqual(["chat", "code", "browser"]);
  });

  it("computes visible panes and moves panes across hidden ones", () => {
    const order = ["code", "chat", "browser"] as const;
    const onlyChatAndBrowser = visiblePanes(order, { code: false, browser: true });
    expect(onlyChatAndBrowser).toEqual(["chat", "browser"]);

    // Moving browser left swaps it with chat even though code is hidden.
    expect(movePane(order, onlyChatAndBrowser, "browser", -1)).toEqual(["code", "browser", "chat"]);
    // Moving past the edge is a no-op.
    expect(movePane(order, onlyChatAndBrowser, "chat", -1)).toEqual(["code", "chat", "browser"]);
  });

  it("reorders panes for drag-and-drop and cycles visible panes", () => {
    expect(reorderPane(["code", "chat", "browser"], "browser", "code")).toEqual([
      "browser",
      "code",
      "chat",
    ]);
    expect(reorderPane(["code", "chat", "browser"], "code", "browser")).toEqual([
      "chat",
      "browser",
      "code",
    ]);

    expect(cycleDockOrder(["code", "chat", "browser"], ["code", "chat"])).toEqual([
      "chat",
      "code",
      "browser",
    ]);
    expect(cycleDockOrder(["code", "chat", "browser"], ["code", "chat", "browser"])).toEqual([
      "chat",
      "browser",
      "code",
    ]);
  });

  it("resizes adjacent pane weights while respecting minimum widths", () => {
    const weights = { code: 1, chat: 1, browser: 1 };
    const resized = resizeAdjacentWeights(weights, "code", "chat", 500, 500, 100, 320, 320);
    expect(resized.code).toBeCloseTo(1.2, 5);
    expect(resized.chat).toBeCloseTo(0.8, 5);
    expect(resized.browser).toBe(1);

    // Clamps so right pane never drops below its minimum width.
    const clamped = resizeAdjacentWeights(weights, "code", "chat", 500, 500, 400, 320, 320);
    expect(clamped.code).toBeCloseTo((2 * 680) / 1000, 5);
    expect(clamped.chat).toBeCloseTo((2 * 320) / 1000, 5);
  });
});
