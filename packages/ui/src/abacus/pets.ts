// How a pet's sprite sheet is laid out: one row per state, eight cells wide.
// The layout is the one Codex pets use, so any of those works here. Version 2
// sheets add two rows for the sixteen directions the pet can look in.

export const CELL = { width: 192, height: 208 } as const;
export const COLUMNS = 8;

export type PetState =
  | "idle"
  | "running-right"
  | "running-left"
  | "waving"
  | "jumping"
  | "failed"
  | "waiting"
  | "running";

/** What the app is doing, as the pet shows it. */
export type PetMood = "idle" | "working" | "waiting" | "done" | "failed";

export const MOOD_STATES: Record<PetMood, PetState> = {
  idle: "idle",
  working: "running",
  waiting: "waiting",
  done: "jumping",
  failed: "failed",
};

interface Animation {
  row: number;
  /** Cells the row uses, by sheet version. */
  frames: [v1: number, v2: number];
  fps: number;
}

const ANIMATIONS: Record<PetState, Animation> = {
  idle: { row: 0, frames: [6, 7], fps: 4 },
  "running-right": { row: 1, frames: [8, 8], fps: 7 },
  "running-left": { row: 2, frames: [8, 8], fps: 7 },
  waving: { row: 3, frames: [4, 4], fps: 5 },
  jumping: { row: 4, frames: [5, 5], fps: 6 },
  failed: { row: 5, frames: [8, 8], fps: 5 },
  waiting: { row: 6, frames: [6, 6], fps: 4 },
  running: { row: 7, frames: [6, 6], fps: 6 },
};

/** Rows of a sheet of `version`. */
export const sheetRows = (version: 1 | 2): number => (version === 2 ? 11 : 9);

/** The sheet version a picture of this size is; null when it is not a sheet. */
export function sheetVersion(width: number, height: number): 1 | 2 | null {
  if (width !== CELL.width * COLUMNS) return null;
  if (height === CELL.height * sheetRows(1)) return 1;
  return height === CELL.height * sheetRows(2) ? 2 : null;
}

export const petFps = (state: PetState): number => ANIMATIONS[state].fps;

/** The cell to show at `tick` of `state`. */
export function petCell(
  state: PetState,
  version: 1 | 2,
  tick: number,
): [column: number, row: number] {
  const { row, frames } = ANIMATIONS[state];
  return [tick % frames[version - 1]!, row];
}

/** The cell that looks towards a point `dx`, `dy` away: sixteen ways, clockwise from up. */
export function lookCell(dx: number, dy: number): [column: number, row: number] {
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const way = (Math.round(degrees / 22.5) + 16) % 16;
  return [way % COLUMNS, 9 + Math.floor(way / COLUMNS)];
}
