const STORAGE_KEY = "turbo-step-countdown";

export interface StepCountdownStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function deviceStorage(): StepCountdownStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function readStepCountdown(
  storage: StepCountdownStorage | null = deviceStorage(),
): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveStepCountdown(
  on: boolean,
  storage: StepCountdownStorage | null = deviceStorage(),
): void {
  try {
    storage?.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {}
}
