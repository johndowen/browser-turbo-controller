const TIMER_SIZE_STORAGE_KEY = "turbo-timer-size";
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
}
