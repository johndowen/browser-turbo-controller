export type Dock = "top" | "bottom";

export const DOCK_STORAGE_KEY = "turbo-ride-controls-dock";
export const DEFAULT_DOCK: Dock = "bottom";

export interface DockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function deviceStorage(): DockStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function readDock(storage: DockStorage | null = deviceStorage()): Dock {
  try {
    const value = storage?.getItem(DOCK_STORAGE_KEY);
    return value === "top" || value === "bottom" ? value : DEFAULT_DOCK;
  } catch {
    return DEFAULT_DOCK;
  }
}

export function saveDock(
  dock: Dock,
  storage: DockStorage | null = deviceStorage(),
): void {
  try {
    storage?.setItem(DOCK_STORAGE_KEY, dock);
  } catch {}
}

export function dockFromPointer(y: number, viewportHeight: number): Dock {
  return y < viewportHeight / 2 ? "top" : "bottom";
}
