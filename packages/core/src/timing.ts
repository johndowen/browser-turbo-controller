import type { RidePhase } from "./ride.js";

export interface WakeLockSentinelPort {
  readonly released: boolean;
  release(): Promise<void>;
}

export interface WakeLockPort {
  request(): Promise<WakeLockSentinelPort>;
}

export function wantsWakeLock(phase: RidePhase | null): boolean {
  return phase === "waiting" || phase === "riding" || phase === "cooldown";
}

export interface ScreenWakeLock {
  update(wanted: boolean): void;
  readonly held: boolean;
}

export function screenWakeLock(
  port: WakeLockPort | null,
  onError: (message: string) => void,
): ScreenWakeLock {
  let wanted = false;
  let sentinel: WakeLockSentinelPort | null = null;
  let pending = false;
  let reported = false;
  const report = (message: string) => {
    if (reported) return;
    reported = true;
    onError(message);
  };
  const release = (s: WakeLockSentinelPort) => {
    if (!s.released) s.release().catch(() => {});
  };

  return {
    get held() {
      return sentinel !== null && !sentinel.released;
    },
    update(next) {
      wanted = next;
      if (!wanted) {
        if (sentinel) release(sentinel);
        sentinel = null;
        return;
      }
      if (pending || (sentinel && !sentinel.released)) return;
      if (!port)
        return report(
          "This browser cannot keep the screen awake, so it may sleep during the Ride.",
        );
      pending = true;
      port.request().then(
        (s) => {
          pending = false;
          if (wanted) sentinel = s;
          else release(s);
        },
        () => {
          pending = false;
          report(
            "The screen could not be kept awake, so it may sleep during the Ride.",
          );
        },
      );
    },
  };
}

export function focusWarning(
  phase: RidePhase | null,
  focused: boolean,
): string | null {
  if (focused || phase === null || phase === "finished") return null;
  return "This tab is in the background. The browser may delay updates to the Turbo; the Workout clock stays correct. Bring the tab back to the front.";
}
