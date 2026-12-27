import { type RefObject, useEffect, useRef } from "react";

export function useDismiss(
  open: boolean,
  inside: readonly RefObject<HTMLElement | null>[],
  onClose: () => void,
): void {
  const close = useRef(onClose);
  close.current = onClose;
  const refs = useRef(inside);
  refs.current = inside;
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target;
      if (
        target instanceof Node &&
        !refs.current.some((r) => r.current?.contains(target))
      )
        close.current();
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);
}
