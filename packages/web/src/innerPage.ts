import { useEffect, useRef } from "react";

export interface InnerPageWindow {
  readonly history: {
    readonly state: unknown;
    pushState(data: unknown, unused: string): void;
    back(): void;
  };
  readonly scrollY: number;
  scrollTo(x: number, y: number): void;
  addEventListener(type: "popstate", listener: () => void): void;
  removeEventListener(type: "popstate", listener: () => void): void;
}

// biome-ignore lint/suspicious/noConfusingVoidType: callers return void
type Closer = () => boolean | Promise<boolean> | undefined | void;

interface Page {
  onBack: Closer;
}

const pages: Page[] = [];
let counter = 0;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function markOf(state: unknown): string | null {
  return isRecord(state) && typeof state.innerPage === "string"
    ? state.innerPage
    : null;
}

function restore(win: InnerPageWindow, y: number): void {
  win.scrollTo(0, y);
  if (typeof requestAnimationFrame !== "function") return;
  let frames = 60;
  const again = () => {
    if (frames <= 0 || pages.length > 0 || win.scrollY === y) return;
    frames -= 1;
    win.scrollTo(0, y);
    requestAnimationFrame(again);
  };
  requestAnimationFrame(again);
}

function drop(page: Page): void {
  const i = pages.indexOf(page);
  if (i >= 0) pages.splice(i, 1);
}

export function openInnerPage(
  win: InnerPageWindow | null,
  onBack: Closer,
): () => void {
  const page: Page = { onBack };
  const others = pages.length;
  pages.push(page);
  if (!win) return () => drop(page);
  const state = win.history.state;
  const existing = markOf(state);
  let mark: string;
  if (existing !== null && others === 0) mark = existing;
  else {
    counter += 1;
    mark = `inner-${counter}`;
    win.history.pushState(
      { ...(isRecord(state) ? state : {}), innerPage: mark },
      "",
    );
  }
  const kept = win.scrollY;
  win.scrollTo(0, 0);
  let closedByPop = false;
  const onPop = () => {
    if (closedByPop || markOf(win.history.state) === mark) return;
    closedByPop = true;
    const result = onBack();
    if (typeof result === "object" && result !== null) {
      void result.then((closed) => {
        if (closed || markOf(win.history.state) === mark) return;
        const now = win.history.state;
        win.history.pushState(
          { ...(isRecord(now) ? now : {}), innerPage: mark },
          "",
        );
        closedByPop = false;
      });
    } else if (result === false) {
      const now = win.history.state;
      win.history.pushState(
        { ...(isRecord(now) ? now : {}), innerPage: mark },
        "",
      );
      closedByPop = false;
    }
  };
  win.addEventListener("popstate", onPop);
  return () => {
    win.removeEventListener("popstate", onPop);
    drop(page);
    if (closedByPop) {
      restore(win, kept);
      return;
    }
    if (markOf(win.history.state) !== mark) return;
    restore(win, kept);
    void Promise.resolve().then(() => {
      if (pages.length === 0 && markOf(win.history.state) === mark)
        win.history.back();
    });
  };
}

export function closeInnerPage(): boolean {
  const page = pages[pages.length - 1];
  if (!page) return false;
  page.onBack();
  return true;
}

export function innerPageOpen(): boolean {
  return pages.length > 0;
}

export function useInnerPage(onBack: Closer, enabled = true): void {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    if (!enabled) return;
    const usable =
      typeof window.history?.pushState === "function" &&
      typeof window.scrollTo === "function";
    return openInnerPage(usable ? window : null, () => latest.current());
  }, [enabled]);
}
