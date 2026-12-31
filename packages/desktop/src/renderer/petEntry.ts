// Ultra-lightweight zero-framework renderer for the Desktop Pet window.
// Loads no React, Tailwind, KaTeX, xterm, or Abacus app chunks.

import type { PetView } from "@abacus/ui/bridge";
import {
  CELL,
  lookCell,
  MOOD_STATES,
  petCell,
  petFps,
  sheetVersion,
  type PetState,
} from "@abacus/ui/pets";
import bead from "@/abacus/pet/bead.webp";
import "./pet.css";

const DRAG_PX = 5;
const WAVE_MS = 1_600;
const DRAG_IDLE_MS = 220;

const SAYS: Record<PetView["mood"], string> = {
  idle: "Abacus is idle",
  working: "Abacus is working",
  waiting: "Abacus is waiting for you",
  done: "Abacus is done",
  failed: "The turn failed",
};

const BADGE_TEXT: Record<Exclude<PetView["mood"], "idle">, string> = {
  working: "Working",
  waiting: "Waiting",
  done: "Done",
  failed: "Failed",
};

const pets = window.abacus?.pets;
const root = document.getElementById("root");
if (!root) throw new Error("the pet window has no #root element");

const button = document.createElement("button");
button.type = "button";
button.className = "pet-btn";

const canvas = document.createElement("canvas");
canvas.className = "pet-canvas";

const pill = document.createElement("span");
pill.className = "pet-pill";
const dot = document.createElement("span");
dot.className = "pet-dot";
const pillLabel = document.createElement("span");
pill.append(dot, pillLabel);

button.append(canvas, pill);
root.append(button);

const ctx = canvas.getContext("2d", { alpha: true });

let view: PetView | null = null;
let look: PetView["look"] = null;
let localAct: PetState | null = null;
let remoteAct: PetView["action"] = null;
let hovered = false;
let pushed = false;
let reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

let currentSheetUrl: string | null = null;
let activeSheet: { url: string; bitmap: ImageBitmap; version: 1 | 2; id: number } | null = null;
let sheetSeq = 0;
let sheetLoadToken = 0;

let activeState: PetState = "idle";
let tick = 0;
let tickTimer: ReturnType<typeof setTimeout> | null = null;
let rafId: number | null = null;
let waveTimer: ReturnType<typeof setTimeout> | null = null;
let dragIdleTimer: ReturnType<typeof setTimeout> | null = null;
let pokeTimer: ReturnType<typeof setTimeout> | null = null;
let lastDrawnKey = "";

let canvasTargetW = 1;
let canvasTargetH = 1;

function syncCanvasSize(): void {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const cssW = Math.max(1, canvas.clientWidth || window.innerWidth);
  const cssH = Math.max(1, canvas.clientHeight || window.innerHeight);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    lastDrawnKey = "";
  }
  canvasTargetW = w;
  canvasTargetH = h;
}

function scheduleDraw(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    drawFrame();
  });
}

function currentState(): PetState {
  const mood = view?.mood ?? "idle";
  return localAct ?? (mood === "idle" && remoteAct ? remoteAct : null) ?? MOOD_STATES[mood];
}

function drawFrame(): void {
  if (!view || !activeSheet || !ctx) return;
  const state = currentState();
  const [col, row] =
    look && activeSheet.version === 2 && state === "idle"
      ? lookCell(look.dx, look.dy)
      : petCell(state, activeSheet.version, tick);
  const key = `${col},${row},${activeSheet.id},${canvasTargetW}x${canvasTargetH}`;
  if (key === lastDrawnKey) return;
  lastDrawnKey = key;

  ctx.clearRect(0, 0, canvasTargetW, canvasTargetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    activeSheet.bitmap,
    col * CELL.width,
    row * CELL.height,
    CELL.width,
    CELL.height,
    0,
    0,
    canvasTargetW,
    canvasTargetH,
  );
}

function syncUi(): void {
  if (!view) return;
  const mood = view.mood;
  button.setAttribute("aria-label", `${view.name}: ${SAYS[mood]}`);
  button.title = SAYS[mood];
  button.classList.toggle("system-placed", view.placedBySystem);
  button.classList.toggle("ready", activeSheet !== null);

  const showBadge = view.statusBadge && (mood !== "idle" || hovered);
  if (mood !== "idle") {
    dot.style.display = "block";
    dot.className = `pet-dot ${mood}`;
    pillLabel.textContent = BADGE_TEXT[mood];
  } else {
    dot.style.display = "none";
    pillLabel.textContent = view.name;
  }
  pill.classList.toggle("visible", showBadge);

  const nextState = currentState();
  if (nextState !== activeState) {
    activeState = nextState;
    restartTicker();
  }
  scheduleDraw();
}

function restartTicker(): void {
  if (tickTimer) {
    clearTimeout(tickTimer);
    tickTimer = null;
  }
  tick = 0;
  if (reducedMotion) {
    scheduleDraw();
    return;
  }
  const intervalMs = 1000 / petFps(activeState);
  const step = () => {
    tick += 1;
    scheduleDraw();
    tickTimer = setTimeout(step, intervalMs);
  };
  tickTimer = setTimeout(step, intervalMs);
}

function setWave(kind: "local" | "remote"): void {
  if (waveTimer) clearTimeout(waveTimer);
  if (kind === "local") localAct = "waving";
  else remoteAct = "waving";
  syncUi();
  waveTimer = setTimeout(() => {
    waveTimer = null;
    if (kind === "local" && localAct === "waving") localAct = null;
    if (kind === "remote" && remoteAct === "waving") remoteAct = null;
    syncUi();
  }, WAVE_MS);
}

function triggerPoke(): void {
  button.classList.remove("poked");
  void button.offsetWidth;
  button.classList.add("poked");
  if (pokeTimer) clearTimeout(pokeTimer);
  pokeTimer = setTimeout(() => {
    button.classList.remove("poked");
    pokeTimer = null;
  }, 260);
}

function loadSheetUrl(url: string, allowFallback: boolean): void {
  if (activeSheet && activeSheet.url === url) return;
  const token = ++sheetLoadToken;
  const img = new Image();
  img.src = url;
  img
    .decode()
    .then(async () => {
      if (token !== sheetLoadToken) return;
      const version = sheetVersion(img.naturalWidth, img.naturalHeight);
      if (!version) {
        img.src = "";
        if (allowFallback && url !== bead) loadSheetUrl(bead, false);
        return;
      }
      const bitmap = await createImageBitmap(img);
      img.src = "";
      if (token !== sheetLoadToken) {
        bitmap.close();
        return;
      }
      activeSheet?.bitmap.close();
      activeSheet = { url, bitmap, version, id: ++sheetSeq };
      lastDrawnKey = "";
      syncUi();
    })
    .catch(() => {
      img.src = "";
      if (token === sheetLoadToken && allowFallback && url !== bead) {
        loadSheetUrl(bead, false);
      }
    });
}

function applyView(next: PetView): void {
  view = next;
  look = next.look;
  remoteAct = next.action;
  if (next.action === "waving") setWave("remote");
  const nextUrl = next.sheet ?? bead;
  if (nextUrl !== currentSheetUrl) {
    currentSheetUrl = nextUrl;
    loadSheetUrl(nextUrl, true);
  }
  syncUi();
}

let press: {
  startX: number;
  startY: number;
  lastX: number;
  dragged: boolean;
  pointerId: number;
} | null = null;

function releaseDrag(clickOpen: boolean): void {
  if (dragIdleTimer) {
    clearTimeout(dragIdleTimer);
    dragIdleTimer = null;
  }
  const held = press;
  press = null;
  if (!held) return;
  try {
    if (button.hasPointerCapture(held.pointerId)) {
      button.releasePointerCapture(held.pointerId);
    }
  } catch {
    // Ignore detached capture errors.
  }
  button.classList.remove("dragging");
  if (held.dragged) {
    pets?.drag(false);
    localAct = null;
    syncUi();
    return;
  }
  if (clickOpen) {
    triggerPoke();
    setWave("local");
    pets?.openApp();
  }
}

button.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  button.setPointerCapture(event.pointerId);
  press = {
    startX: event.screenX,
    startY: event.screenY,
    lastX: event.screenX,
    dragged: false,
    pointerId: event.pointerId,
  };
});

button.addEventListener("pointermove", (event) => {
  const held = press;
  if (!held) return;
  if (event.buttons === 0) {
    releaseDrag(false);
    return;
  }
  const dx = event.screenX - held.startX;
  const dy = event.screenY - held.startY;
  if (!held.dragged && Math.hypot(dx, dy) < DRAG_PX) return;
  if (!held.dragged) {
    pets?.drag(true);
    held.dragged = true;
    button.classList.add("dragging");
  }
  const stepX = event.screenX - held.lastX;
  held.lastX = event.screenX;
  if (Math.abs(stepX) >= 2) {
    localAct = stepX > 0 ? "running-right" : "running-left";
    syncUi();
    if (dragIdleTimer) clearTimeout(dragIdleTimer);
    dragIdleTimer = setTimeout(() => {
      if (press?.dragged) {
        localAct = null;
        syncUi();
      }
    }, DRAG_IDLE_MS);
  }
});

button.addEventListener("pointerup", () => releaseDrag(true));
button.addEventListener("pointercancel", () => releaseDrag(false));
button.addEventListener("lostpointercapture", () => releaseDrag(false));
button.addEventListener("pointerenter", () => {
  hovered = true;
  syncUi();
});
button.addEventListener("pointerleave", () => {
  hovered = false;
  syncUi();
});
button.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  releaseDrag(false);
  pets?.menu();
});

window.addEventListener("blur", () => releaseDrag(false));
window.addEventListener("resize", () => {
  syncCanvasSize();
  scheduleDraw();
});

const motionMq = matchMedia("(prefers-reduced-motion: reduce)");
motionMq.addEventListener("change", () => {
  reducedMotion = motionMq.matches;
  restartTicker();
});

window.addEventListener("beforeunload", () => {
  releaseDrag(false);
  if (tickTimer) clearTimeout(tickTimer);
  if (rafId !== null) cancelAnimationFrame(rafId);
  activeSheet?.bitmap.close();
  activeSheet = null;
});

syncCanvasSize();
restartTicker();

if (pets) {
  void pets.view().then((initial) => {
    if (!pushed) applyView(initial);
  });
  pets.onView((next) => {
    pushed = true;
    applyView(next);
  });
  pets.onLook((nextLook) => {
    look = nextLook;
    scheduleDraw();
  });
  pets.onMood?.((mood, nextLook) => {
    if (view) view = { ...view, mood, look: nextLook };
    look = nextLook;
    syncUi();
  });
  pets.onAction?.((nextAction) => {
    if (nextAction === "waving") {
      setWave("remote");
      return;
    }
    remoteAct = nextAction;
    syncUi();
  });
}
