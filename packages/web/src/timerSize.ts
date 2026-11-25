import { useEffect, useState } from "react";

const TIMER_SIZE_STORAGE_KEY = "turbo-timer-size";
const TIMER_SIZE_EVENT = "turbo-timer-size-change";
export const TIMER_SIZES = ["large", "larger", "largest"] as const;
export type TimerSize = (typeof TIMER_SIZES)[number];
const DEFAULT_TIMER_SIZE: TimerSize = "large";
export const TIMER_SIZE_LABELS: Record<TimerSize, string> = {
  large: "Large",
  larger: "Larger",
  largest: "Largest",
};

export interface TimerSizeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function deviceStorage(): TimerSizeStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function readTimerSize(
  storage: TimerSizeStorage | null = deviceStorage(),
): TimerSize {
  try {
    const raw = storage?.getItem(TIMER_SIZE_STORAGE_KEY);
    return TIMER_SIZES.find((s) => s === raw) ?? DEFAULT_TIMER_SIZE;
  } catch {
    return DEFAULT_TIMER_SIZE;
  }
}

export function applyTimerSize(
  size: TimerSize,
  storage: TimerSizeStorage | null = deviceStorage(),
  root: { dataset: DOMStringMap } = document.documentElement,
): void {
  root.dataset.timerSize = size;
  try {
    storage?.setItem(TIMER_SIZE_STORAGE_KEY, size);
  } catch {}
  try {
    window.dispatchEvent(new Event(TIMER_SIZE_EVENT));
  } catch {}
}

export function nextTimerSize(size: TimerSize): TimerSize {
  const at = TIMER_SIZES.indexOf(size);
  return TIMER_SIZES[(at + 1) % TIMER_SIZES.length] ?? DEFAULT_TIMER_SIZE;
}

export function useTimerSize(): TimerSize {
  const [size, setSize] = useState(() => readTimerSize());
  useEffect(() => {
    const sync = () => setSize(readTimerSize());
    window.addEventListener(TIMER_SIZE_EVENT, sync);
    return () => window.removeEventListener(TIMER_SIZE_EVENT, sync);
  }, []);
  return size;
}
