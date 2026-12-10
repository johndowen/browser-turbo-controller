import { useEffect, useState } from "react";

const TEXT_SIZE_STORAGE_KEY = "turbo-text-size";
const OLD_TIMER_SIZE_STORAGE_KEY = "turbo-timer-size";
const TEXT_SIZE_EVENT = "turbo-text-size-change";
export const TEXT_SIZES = ["standard", "large", "largest"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
const DEFAULT_TEXT_SIZE: TextSize = "standard";
export const TEXT_SIZE_LABELS: Record<TextSize, string> = {
  standard: "Standard",
  large: "Large",
  largest: "Largest",
};
const MIGRATED_FROM_TIMER_SIZE: Record<string, TextSize> = {
  larger: "large",
  largest: "largest",
};

export interface TextSizeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function deviceStorage(): TextSizeStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function save(storage: TextSizeStorage | null, size: TextSize): void {
  try {
    storage?.setItem(TEXT_SIZE_STORAGE_KEY, size);
  } catch {}
}

export function readTextSize(
  storage: TextSizeStorage | null = deviceStorage(),
): TextSize {
  try {
    const saved = TEXT_SIZES.find(
      (s) => s === storage?.getItem(TEXT_SIZE_STORAGE_KEY),
    );
    const old = storage?.getItem(OLD_TIMER_SIZE_STORAGE_KEY) ?? null;
    if (saved) {
      if (old !== null) storage?.removeItem(OLD_TIMER_SIZE_STORAGE_KEY);
      return saved;
    }
    if (old !== null) {
      const migrated = MIGRATED_FROM_TIMER_SIZE[old] ?? DEFAULT_TEXT_SIZE;
      storage?.removeItem(OLD_TIMER_SIZE_STORAGE_KEY);
      save(storage, migrated);
      return migrated;
    }
    save(storage, DEFAULT_TEXT_SIZE);
    return DEFAULT_TEXT_SIZE;
  } catch {
    return DEFAULT_TEXT_SIZE;
  }
}

export function applyTextSize(
  size: TextSize,
  storage: TextSizeStorage | null = deviceStorage(),
  root: { dataset: DOMStringMap } = document.documentElement,
): void {
  root.dataset.textSize = size;
  save(storage, size);
  try {
    window.dispatchEvent(new Event(TEXT_SIZE_EVENT));
  } catch {}
}

export function nextTextSize(size: TextSize): TextSize {
  const at = TEXT_SIZES.indexOf(size);
  return TEXT_SIZES[(at + 1) % TEXT_SIZES.length] ?? DEFAULT_TEXT_SIZE;
}

export function useTextSize(): TextSize {
  const [size, setSize] = useState(() => readTextSize());
  useEffect(() => {
    const sync = () => setSize(readTextSize());
    window.addEventListener(TEXT_SIZE_EVENT, sync);
    return () => window.removeEventListener(TEXT_SIZE_EVENT, sync);
  }, []);
  return size;
}
