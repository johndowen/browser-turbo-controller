import { onAccountChange } from "./accountIdentity.js";

const EXPIRY_KEY = "session-expiry";

export const storedSessionExpiry = (): number | null => {
  try {
    const raw = localStorage.getItem(EXPIRY_KEY);
    const n = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};

export const recordSessionExpiry = (expiry: number | null): void => {
  try {
    if (expiry === null) localStorage.removeItem(EXPIRY_KEY);
    else localStorage.setItem(EXPIRY_KEY, String(expiry));
  } catch {}
};

export type GateState = "checking" | "in" | "out" | "unreachable";

export interface GateFacts {
  readonly reachable: boolean;
  readonly signedIn: boolean;
  readonly storedExpiry: number | null;
  readonly now: number;
}

export const decideGate = (f: GateFacts): GateState => {
  if (f.reachable) return f.signedIn ? "in" : "out";
  if (f.storedExpiry !== null && f.storedExpiry > f.now) return "in";
  return "unreachable";
};

let rideActive = false;
const rideListeners = new Set<() => void>();
export const setRideActive = (active: boolean): void => {
  if (rideActive === active) return;
  rideActive = active;
  for (const fn of [...rideListeners]) fn();
};
export const isRideActive = (): boolean => rideActive;
export const onRideActiveChange = (fn: () => void): (() => void) => {
  rideListeners.add(fn);
  return () => {
    rideListeners.delete(fn);
  };
};
export { onAccountChange };
