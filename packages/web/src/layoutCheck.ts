// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
export interface LayoutBox {
  readonly name: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutScreen {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly controls: readonly LayoutBox[];
  readonly menu: LayoutBox | null;
  readonly bottomClearance: number;
}

const OVERLAP_TOLERANCE = 1;

export function checkLayout(screen: LayoutScreen): string[] {
  const problems: string[] = [];
  const { controls } = screen;

  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i]!;
      const b = controls[j]!;
      const across =
        Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
      const down =
        Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
      if (across > OVERLAP_TOLERANCE && down > OVERLAP_TOLERANCE)
        problems.push(`${a.name} overlaps ${b.name}`);
    }
  }

  for (const c of controls) {
    if (
      c.left < 0 ||
      c.left + c.width > screen.viewportWidth + OVERLAP_TOLERANCE
    ) {
      problems.push(
        `${c.name} makes the page scroll sideways at ${screen.viewportWidth}px`,
      );
    }
  }

  if (screen.menu && controls.length > 0) {
    const last = controls.reduce((a, b) =>
      b.top + b.height > a.top + a.height ? b : a,
    );
    const lastBottomInViewport = screen.viewportHeight - screen.bottomClearance;
    if (lastBottomInViewport > screen.menu.top)
      problems.push(`${last.name} is hidden behind the bottom menu`);
  }
  return problems;
}
