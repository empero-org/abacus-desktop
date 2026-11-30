// Persistent dockable layout state for workspace panes (Chat, Code, Browser).
// Pure helpers so ordering, drag-and-drop, and divider resizing are unit-testable.

export type PaneId = "chat" | "code" | "browser";

export const DEFAULT_PANE_ORDER: readonly PaneId[] = ["code", "chat", "browser"];

export const DEFAULT_PANE_WEIGHTS: Readonly<Record<PaneId, number>> = {
  code: 1.3,
  chat: 1,
  browser: 1,
};

export const PANE_MIN_WIDTH: Readonly<Record<PaneId, number>> = {
  chat: 320,
  code: 320,
  browser: 300,
};

export const DOCK_ORDER_KEY = "abacus.dockOrder";
export const DOCK_WEIGHTS_KEY = "abacus.dockWeights";

const ALL_PANES: readonly PaneId[] = ["chat", "code", "browser"];

function isPaneId(value: unknown): value is PaneId {
  return value === "chat" || value === "code" || value === "browser";
}

/** Validate and normalize a stored pane order, falling back to DEFAULT_PANE_ORDER. */
export function normalizeOrder(input: unknown): PaneId[] {
  if (!Array.isArray(input)) return [...DEFAULT_PANE_ORDER];
  const seen = new Set<PaneId>();
  const valid: PaneId[] = [];
  for (const item of input) {
    if (isPaneId(item) && !seen.has(item)) {
      seen.add(item);
      valid.push(item);
    }
  }
  for (const pane of ALL_PANES) {
    if (!seen.has(pane)) valid.push(pane);
  }
  return valid.length === ALL_PANES.length ? valid : [...DEFAULT_PANE_ORDER];
}

export function loadDockOrder(): PaneId[] {
  try {
    const raw = localStorage.getItem(DOCK_ORDER_KEY);
    if (!raw) return [...DEFAULT_PANE_ORDER];
    return normalizeOrder(JSON.parse(raw));
  } catch {
    return [...DEFAULT_PANE_ORDER];
  }
}

export function saveDockOrder(order: readonly PaneId[]): void {
  try {
    localStorage.setItem(DOCK_ORDER_KEY, JSON.stringify(normalizeOrder(order)));
  } catch {
    // Ignore storage failures in private/restricted environments.
  }
}

export function loadDockWeights(): Record<PaneId, number> {
  try {
    const raw = localStorage.getItem(DOCK_WEIGHTS_KEY);
    if (!raw) return { ...DEFAULT_PANE_WEIGHTS };
    const parsed = JSON.parse(raw) as Partial<Record<PaneId, unknown>>;
    return {
      chat:
        typeof parsed.chat === "number" && Number.isFinite(parsed.chat) && parsed.chat > 0.1
          ? parsed.chat
          : DEFAULT_PANE_WEIGHTS.chat,
      code:
        typeof parsed.code === "number" && Number.isFinite(parsed.code) && parsed.code > 0.1
          ? parsed.code
          : DEFAULT_PANE_WEIGHTS.code,
      browser:
        typeof parsed.browser === "number" &&
        Number.isFinite(parsed.browser) &&
        parsed.browser > 0.1
          ? parsed.browser
          : DEFAULT_PANE_WEIGHTS.browser,
    };
  } catch {
    return { ...DEFAULT_PANE_WEIGHTS };
  }
}

export function saveDockWeights(weights: Record<PaneId, number>): void {
  try {
    localStorage.setItem(DOCK_WEIGHTS_KEY, JSON.stringify(weights));
  } catch {
    // Ignore storage failures.
  }
}

/** Return the ordered list of currently visible panes. */
export function visiblePanes(
  order: readonly PaneId[],
  open: { code: boolean; browser: boolean },
): PaneId[] {
  return order.filter((id) => {
    if (id === "chat") return true;
    if (id === "code") return open.code;
    return open.browser;
  });
}

/** Move `id` one slot left (-1) or right (+1) among the currently visible panes. */
export function movePane(
  order: readonly PaneId[],
  visible: readonly PaneId[],
  id: PaneId,
  direction: -1 | 1,
): PaneId[] {
  const vIdx = visible.indexOf(id);
  if (vIdx === -1) return [...order];
  const neighbor = visible[vIdx + direction];
  if (!neighbor) return [...order];
  const next = [...order];
  const a = next.indexOf(id);
  const b = next.indexOf(neighbor);
  if (a === -1 || b === -1) return next;
  next[a] = neighbor;
  next[b] = id;
  return next;
}

/** Drag-and-drop reorder: move `fromId` to the slot occupied by `toId`. */
export function reorderPane(order: readonly PaneId[], fromId: PaneId, toId: PaneId): PaneId[] {
  if (fromId === toId) return [...order];
  const next = [...order];
  const fromIdx = next.indexOf(fromId);
  const toIdx = next.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1) return next;
  next.splice(fromIdx, 1);
  next.splice(toIdx, 0, fromId);
  return next;
}

/** Swap or rotate visible panes for the TopBar quick-swap button. */
export function cycleDockOrder(order: readonly PaneId[], visible: readonly PaneId[]): PaneId[] {
  if (visible.length < 2) return [...order];
  const next = [...order];
  const indices = visible.map((id) => next.indexOf(id));
  for (let i = 0; i < visible.length; i += 1) {
    const targetIdx = indices[i];
    const sourcePane = visible[(i + 1) % visible.length];
    if (targetIdx !== undefined && targetIdx !== -1 && sourcePane) {
      next[targetIdx] = sourcePane;
    }
  }
  return next;
}

/** Proportionally update weights of two adjacent panes during divider drag. */
export function resizeAdjacentWeights(
  weights: Record<PaneId, number>,
  leftId: PaneId,
  rightId: PaneId,
  leftPx: number,
  rightPx: number,
  deltaPx: number,
  minLeftPx = PANE_MIN_WIDTH[leftId],
  minRightPx = PANE_MIN_WIDTH[rightId],
): Record<PaneId, number> {
  const totalPx = leftPx + rightPx;
  if (totalPx <= 0) return weights;
  const maxLeft = Math.max(minLeftPx, totalPx - minRightPx);
  const nextLeftPx = Math.min(maxLeft, Math.max(minLeftPx, leftPx + deltaPx));
  const nextRightPx = Math.max(1, totalPx - nextLeftPx);
  const weightSum = weights[leftId] + weights[rightId];
  return {
    ...weights,
    [leftId]: (weightSum * nextLeftPx) / (nextLeftPx + nextRightPx),
    [rightId]: (weightSum * nextRightPx) / (nextLeftPx + nextRightPx),
  };
}

/** Attach pointer-capture drag listeners to resize two adjacent dock panes. */
export function startDividerDrag(opts: {
  handle: HTMLDivElement;
  pointerId: number;
  startX: number;
  leftEl: HTMLElement;
  rightEl: HTMLElement;
  leftId: PaneId;
  rightId: PaneId;
  startWeights: Record<PaneId, number>;
  onWeights: (weights: Record<PaneId, number>) => void;
  onResizingChange: (resizing: boolean) => void;
}): void {
  const { handle, pointerId, startX, leftEl, rightEl, leftId, rightId, startWeights } = opts;
  handle.setPointerCapture(pointerId);
  opts.onResizingChange(true);
  const startLeftPx = leftEl.getBoundingClientRect().width;
  const startRightPx = rightEl.getBoundingClientRect().width;
  const onMove = (moved: PointerEvent) =>
    opts.onWeights(
      resizeAdjacentWeights(
        startWeights,
        leftId,
        rightId,
        startLeftPx,
        startRightPx,
        moved.clientX - startX,
      ),
    );
  const onDone = () => {
    opts.onResizingChange(false);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onDone);
    handle.removeEventListener("pointercancel", onDone);
  };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onDone);
  handle.addEventListener("pointercancel", onDone);
}
