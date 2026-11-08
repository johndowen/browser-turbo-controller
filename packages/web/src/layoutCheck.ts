// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/** One rectangle on a screen, in CSS pixels from the top-left of the scrolled page. */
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
  /** Controls in the scrolling content. The fixed bottom menu is not one of them. */
  readonly controls: readonly LayoutBox[];
  /** The fixed bottom menu, in viewport coordinates, or null when the screen has none. */
  readonly menu: LayoutBox | null;
  /** Space under the content that lets the last control scroll above the menu. */
  readonly bottomClearance: number;
}

const OVERLAP_TOLERANCE = 1;

/** Plain-language problems; empty when the screen is fine. */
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
    // Scrolled to the end, the content's bottom edge sits at the viewport bottom, minus the clearance.
    const last = controls.reduce((a, b) =>
      b.top + b.height > a.top + a.height ? b : a,
    );
    const lastBottomInViewport = screen.viewportHeight - screen.bottomClearance;
    if (lastBottomInViewport > screen.menu.top)
      problems.push(`${last.name} is hidden behind the bottom menu`);
  }
  return problems;
}
