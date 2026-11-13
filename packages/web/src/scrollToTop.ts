// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
import { useLayoutEffect } from "react";

export function scrollToTop(
  target: { scrollTo(x: number, y: number): void } = window,
): void {
  target.scrollTo(0, 0);
}

export function useScrollToTop(key: string): void {
  useLayoutEffect(() => {
    scrollToTop();
  }, [key]);
}
