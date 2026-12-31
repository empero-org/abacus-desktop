// Drag and cursor-look loops for the Electron BrowserWindow fallback.

import { screen, type BrowserWindow } from "electron";
import type { PetView } from "@abacus/ui/bridge";
import { keptWithin, LOOK_IDLE_MS } from "./petMotion.js";

const FOLLOW_MS = 16;
const LOOK_MS = 150;

export function startElectronDrag(
  window: BrowserWindow,
  size: { width: number; height: number },
  onStop: () => void,
): ReturnType<typeof setInterval> {
  const from = screen.getCursorScreenPoint();
  const start = window.getBounds();
  let lastDisplayId = screen.getDisplayNearestPoint(from).id;
  let lastPos = { x: start.x, y: start.y };

  return setInterval(() => {
    if (window.isDestroyed()) {
      onStop();
      return;
    }
    const now = screen.getCursorScreenPoint();
    const at = { x: start.x + now.x - from.x, y: start.y + now.y - from.y };
    const display = screen.getDisplayNearestPoint(now);
    const clamped = keptWithin(at, size, display.workArea);
    if (clamped.x === lastPos.x && clamped.y === lastPos.y) return;
    lastPos = clamped;
    if (display.id === lastDisplayId) window.setPosition(clamped.x, clamped.y);
    else {
      lastDisplayId = display.id;
      window.setBounds({ ...clamped, ...size });
    }
  }, FOLLOW_MS);
}

export function startElectronLook(
  window: BrowserWindow,
  shouldSkip: () => boolean,
  onLook: (look: PetView["look"]) => void,
): ReturnType<typeof setInterval> {
  let last = "";
  let lastMoveAt = Date.now();
  let hasLook = false;

  return setInterval(() => {
    if (window.isDestroyed() || shouldSkip()) return;
    const pointer = screen.getCursorScreenPoint();
    const key = `${pointer.x},${pointer.y}`;
    if (key !== last) {
      last = key;
      lastMoveAt = Date.now();
      hasLook = true;
      const { x, y, width, height } = window.getBounds();
      onLook({ dx: pointer.x - (x + width / 2), dy: pointer.y - (y + height / 2) });
    } else if (hasLook && Date.now() - lastMoveAt >= LOOK_IDLE_MS) {
      hasLook = false;
      onLook(null);
    }
  }, LOOK_MS);
}
