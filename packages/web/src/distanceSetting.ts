const STORAGE_KEY = "turbo-distance-view";

export type DistanceView = "speed" | "distance";

export interface DistanceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function deviceStorage(): DistanceStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function readDistanceView(
  storage: DistanceStorage | null = deviceStorage(),
): DistanceView {
  try {
    return storage?.getItem(STORAGE_KEY) === "distance" ? "distance" : "speed";
  } catch {
    return "speed";
  }
}

export function saveDistanceView(
  view: DistanceView,
  storage: DistanceStorage | null = deviceStorage(),
): void {
  try {
    storage?.setItem(STORAGE_KEY, view);
  } catch {}
}

export function nextDistanceView(view: DistanceView): DistanceView {
  return view === "speed" ? "distance" : "speed";
}
