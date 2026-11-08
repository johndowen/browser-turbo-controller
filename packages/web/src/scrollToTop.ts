// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
import { useLayoutEffect } from "react";

/** Jump to the top of the page, so a new screen opens with its Back button and title on screen. */
export function scrollToTop(
  target: { scrollTo(x: number, y: number): void } = window,
): void {
  target.scrollTo(0, 0);
}

/** Scroll to the top whenever `key` changes (and on first show). */
export function useScrollToTop(key: string): void {
  useLayoutEffect(() => {
    scrollToTop();
  }, [key]);
}
