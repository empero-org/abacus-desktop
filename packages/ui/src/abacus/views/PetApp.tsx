// The pet's own window: one sprite, nothing else. It shows what abacus is
// doing, can be picked up and put somewhere else, and brings the app forward
// when clicked. While nothing changes it draws a handful of frames a second.

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { PetView } from "../bridge.js";
import {
  CELL,
  COLUMNS,
  lookCell,
  MOOD_STATES,
  petCell,
  petFps,
  sheetRows,
  sheetVersion,
  type PetState,
} from "../pets.js";
import bead from "../pet/bead.webp";

/** Further than this and the press is a drag, not a click. */
const DRAG_PX = 5;
/** How long a clicked pet waves. */
const WAVE_MS = 1_600;

const SAYS: Record<PetView["mood"], string> = {
  idle: "Abacus is idle",
  working: "Abacus is working",
  waiting: "Abacus is waiting for you",
  done: "Abacus is done",
  failed: "The turn failed",
};

export function PetApp() {
  const pets = window.abacus?.pets;
  const [view, setView] = useState<PetView | null>(null);
  const [look, setLook] = useState<PetView["look"]>(null);
  const [sheet, setSheet] = useState<{ url: string; version: 1 | 2 } | null>(null);
  /** What the person makes it do, over what the app does. */
  const [act, setAct] = useState<PetState | null>(null);

  // The window is see-through; the page must not paint over that.
  useEffect(() => {
    document.documentElement.classList.add("pet-window");
  }, []);

  useEffect(() => {
    if (!pets) return;
    void pets.view().then(setView);
    const stopView = pets.onView((next) => {
      setView(next);
      setLook(next.look);
    });
    const stopLook = pets.onLook(setLook);
    return () => {
      stopView();
      stopLook();
    };
  }, [pets]);

  // A sheet's shape says which version it is.
  const url = view ? (view.sheet ?? bead) : null;
  useEffect(() => {
    if (!url) return;
    let stale = false;
    const picture = new Image();
    picture.src = url;
    picture
      .decode()
      .then(() => {
        const version = sheetVersion(picture.naturalWidth, picture.naturalHeight);
        if (!stale && version) setSheet({ url, version });
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [url]);

  const mood = view?.mood ?? "idle";
  const state = act ?? MOOD_STATES[mood];
  const tick = useTicks(state);

  const press = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { x: event.screenX, y: event.screenY, dragged: false };
  };
  const move = (event: PointerEvent) => {
    const held = press.current;
    if (!held) return;
    const dx = event.screenX - held.x;
    if (!held.dragged && Math.hypot(dx, event.screenY - held.y) < DRAG_PX) return;
    if (!held.dragged) pets?.drag(true);
    held.dragged = true;
    if (Math.abs(event.movementX) > 0) {
      setAct(event.movementX > 0 ? "running-right" : "running-left");
    }
  };
  const up = () => {
    const held = press.current;
    press.current = null;
    if (!held) return;
    if (held.dragged) {
      pets?.drag(false);
      setAct(null);
      return;
    }
    setAct("waving");
    pets?.openApp();
  };
  useEffect(() => {
    if (act !== "waving") return;
    const timer = setTimeout(() => setAct(null), WAVE_MS);
    return () => clearTimeout(timer);
  }, [act]);

  if (!view || !sheet) return null;
  const [column, row] =
    look && sheet.version === 2 && state === "idle"
      ? lookCell(look.dx, look.dy)
      : petCell(state, sheet.version, tick);
  const rows = sheetRows(sheet.version);
  return (
    <button
      type="button"
      aria-label={`${view.name}: ${SAYS[mood]}`}
      title={SAYS[mood]}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(event) => {
        event.preventDefault();
        pets?.menu();
      }}
      // Where windows may not move themselves, the system moves this one.
      className={
        view.placedBySystem ? "app-drag block" : "block cursor-grab active:cursor-grabbing"
      }
      style={{
        width: "100vw",
        aspectRatio: `${CELL.width} / ${CELL.height}`,
        backgroundImage: `url("${sheet.url}")`,
        backgroundSize: `${COLUMNS * 100}% ${rows * 100}%`,
        backgroundPosition: `${(column / (COLUMNS - 1)) * 100}% ${(row / (rows - 1)) * 100}%`,
      }}
    />
  );
}

/** Counts the frames of `state`, from its first; stands still for people who asked for less motion. */
function useTicks(state: PetState): number {
  const [ticks, setTicks] = useState({ state, tick: 0 });
  useEffect(() => {
    setTicks({ state, tick: 0 });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(
      () => setTicks((at) => ({ ...at, tick: at.tick + 1 })),
      1000 / petFps(state),
    );
    return () => clearInterval(timer);
  }, [state]);
  return ticks.state === state ? ticks.tick : 0;
}
