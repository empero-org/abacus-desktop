import type { Rectangle } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultCorner, keptWithin, petSettings, RoamController } from "./petMotion.js";

const AREA: Rectangle = { x: 0, y: 0, width: 1280, height: 720 };

describe("petMotion", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("normalizes petSettings with safe defaults", () => {
    expect(petSettings(null)).toEqual({
      shown: false,
      pet: "bead",
      size: "medium",
      at: null,
      cursorLook: true,
      roaming: false,
      statusBadge: true,
      alwaysOnTop: true,
    });
    expect(
      petSettings({
        shown: true,
        pet: "yuki",
        size: "large",
        at: { x: 100, y: 200 },
        cursorLook: false,
        roaming: true,
        statusBadge: false,
        alwaysOnTop: false,
      }),
    ).toEqual({
      shown: true,
      pet: "yuki",
      size: "large",
      at: { x: 100, y: 200 },
      cursorLook: false,
      roaming: true,
      statusBadge: false,
      alwaysOnTop: false,
    });
  });

  it("clamps pet position within workArea and computes default corner", () => {
    expect(keptWithin({ x: -50, y: 2000 }, { width: 104, height: 113 }, AREA)).toEqual({
      x: 0,
      y: 607,
    });
    expect(defaultCorner({ width: 104, height: 113 }, AREA)).toEqual({
      x: 1152,
      y: 583,
    });
  });

  it("roams horizontally within bounds, pauses near pointer, and stops cleanly", () => {
    let rect: Rectangle = { x: 500, y: 580, width: 104, height: 113 };
    let pointer = { x: 0, y: 0 };
    const actions: Array<string | null> = [];
    const moves: Array<{ x: number; y: number }> = [];

    const roam = new RoamController(
      {
        bounds: () => rect,
        workArea: () => AREA,
        pointer: () => pointer,
        move: (x, y) => {
          rect = { ...rect, x, y };
          moves.push({ x, y });
        },
        action: (next) => actions.push(next),
      },
      () => 0.8,
      () => Date.now(),
    );

    roam.setEnabled(true);
    vi.advanceTimersByTime(4_500);
    expect(moves.length).toBeGreaterThan(0);
    expect(actions[0]).toBe("running-right");
    // Ensure no duplicate consecutive positions were emitted
    for (let i = 1; i < moves.length; i++) {
      expect(moves[i]!.x).not.toBe(moves[i - 1]!.x);
    }

    const xBeforePause = rect.x;
    pointer = { x: rect.x + 20, y: rect.y + 20 };
    vi.advanceTimersByTime(400);
    expect(rect.x).toBe(xBeforePause);
    expect(actions.at(-1)).toBeNull();

    // Moving pointer away resumes smoothly without teleporting
    pointer = { x: 0, y: 0 };
    vi.advanceTimersByTime(64);
    expect(Math.abs(rect.x - xBeforePause)).toBeLessThanOrEqual(8);

    roam.stop();
    expect(roam.running).toBe(false);
  });
});
