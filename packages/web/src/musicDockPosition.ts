export interface DockPosition {
  readonly x: number;
  readonly y: number;
}

export interface DockBounds {
  readonly width: number;
  readonly height: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export const DOCK_POSITION_KEY = "turbo-ride-music-dock-position";
export const DOCK_AVOIDS =
  "button, a[href], input, select, textarea, [role='button'], .wk-graph, .ride-live .ride-dial, .ride-pill, .ride-lapline";
const DOCK_KEY_STEP = 16;
const GRID_STEP = 8;

export function clampPosition(pos: DockPosition, b: DockBounds): DockPosition {
  const maxX = Math.max(0, b.viewportWidth - b.width);
  const maxY = Math.max(0, b.viewportHeight - b.height);
  return {
    x: Math.min(maxX, Math.max(0, pos.x)),
    y: Math.min(maxY, Math.max(0, pos.y)),
  };
}

export function parsePosition(raw: string | null): DockPosition | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    if (!("x" in value) || !("y" in value)) return null;
    const { x, y } = value;
    return typeof x === "number" &&
      typeof y === "number" &&
      Number.isFinite(x) &&
      Number.isFinite(y)
      ? { x, y }
      : null;
  } catch {
    return null;
  }
}

export function loadPosition(): DockPosition | null {
  try {
    return parsePosition(localStorage.getItem(DOCK_POSITION_KEY));
  } catch {
    return null;
  }
}

export function savePosition(pos: DockPosition): void {
  try {
    localStorage.setItem(DOCK_POSITION_KEY, JSON.stringify(pos));
  } catch {
    return;
  }
}

export function panelOpensAbove(
  pos: DockPosition | null,
  height: number,
  viewportHeight: number,
): boolean {
  return pos === null || pos.y + height / 2 > viewportHeight / 2;
}

export function arrowStep(key: string): DockPosition | null {
  switch (key) {
    case "ArrowLeft":
      return { x: -DOCK_KEY_STEP, y: 0 };
    case "ArrowRight":
      return { x: DOCK_KEY_STEP, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -DOCK_KEY_STEP };
    case "ArrowDown":
      return { x: 0, y: DOCK_KEY_STEP };
    default:
      return null;
  }
}

export interface ControlRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

function covers(pos: DockPosition, b: DockBounds, c: ControlRect): boolean {
  return (
    pos.x < c.right - 1 &&
    c.left < pos.x + b.width - 1 &&
    pos.y < c.bottom - 1 &&
    c.top < pos.y + b.height - 1
  );
}

export function coversControl(
  pos: DockPosition,
  b: DockBounds,
  controls: readonly ControlRect[],
): boolean {
  return controls.some((c) => covers(pos, b, c));
}

export function clearOfControls(
  pos: DockPosition,
  b: DockBounds,
  controls: readonly ControlRect[],
): DockPosition {
  const start = clampPosition(pos, b);
  if (!coversControl(start, b, controls)) return start;
  const candidates: DockPosition[] = [];
  for (const c of controls) {
    candidates.push(
      { x: start.x, y: c.top - b.height },
      { x: start.x, y: c.bottom },
      { x: c.left - b.width, y: start.y },
      { x: c.right, y: start.y },
    );
  }
  const byDistance = (a: DockPosition, z: DockPosition) =>
    Math.hypot(a.x - start.x, a.y - start.y) -
    Math.hypot(z.x - start.x, z.y - start.y);
  const edgeClear = candidates
    .map((p) => clampPosition(p, b))
    .filter((p) => !coversControl(p, b, controls))
    .sort(byDistance);
  if (edgeClear[0]) return edgeClear[0];
  const maxX = Math.max(0, b.viewportWidth - b.width);
  const maxY = Math.max(0, b.viewportHeight - b.height);
  const grid: DockPosition[] = [];
  for (let y = 0; y <= maxY + GRID_STEP; y += GRID_STEP) {
    for (let x = 0; x <= maxX + GRID_STEP; x += GRID_STEP) {
      const p = { x: Math.min(x, maxX), y: Math.min(y, maxY) };
      if (!coversControl(p, b, controls)) grid.push(p);
    }
  }
  return grid.sort(byDistance)[0] ?? start;
}
