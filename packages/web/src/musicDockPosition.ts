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
const DOCK_KEY_STEP = 16;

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
