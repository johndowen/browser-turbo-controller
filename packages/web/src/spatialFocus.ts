export type Direction = "up" | "down" | "left" | "right";

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const centre = (b: Box) => ({
  x: b.left + b.width / 2,
  y: b.top + b.height / 2,
});

/**
 * The index of the box focus should move to from `from` in `direction`, or
 * null if nothing lies that way. Prefers the nearest box roughly in line.
 */
export function pickNext(
  from: Box,
  others: readonly Box[],
  direction: Direction,
): number | null {
  const origin = centre(from);
  let best: number | null = null;
  let bestScore = Infinity;
  others.forEach((box, index) => {
    const c = centre(box);
    const dx = c.x - origin.x;
    const dy = c.y - origin.y;
    const along =
      direction === "left"
        ? -dx
        : direction === "right"
          ? dx
          : direction === "up"
            ? -dy
            : dy;
    if (along <= 0) return;
    const across =
      direction === "left" || direction === "right"
        ? Math.abs(dy)
        : Math.abs(dx);
    const score = along + across * 2;
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
}
