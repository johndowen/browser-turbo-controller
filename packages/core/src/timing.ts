/**
 * Keeping a Ride on time in a browser. The Workout clock itself lives in the
 * Ride (derived from timestamps, see Ride.tick); this module holds the screen
 * wake lock and the warning shown when the tab is in the background, both as
 * pure logic behind a small port so the browser API stays at the edge.
 */
import type { RidePhase } from "./ride.js";

/** A held wake lock. The browser may release it on its own, for example when the tab is hidden. */
export interface WakeLockSentinelPort {
  readonly released: boolean;
  release(): Promise<void>;
}

/** Requests a screen wake lock; rejects if the browser refuses. */
export interface WakeLockPort {
  request(): Promise<WakeLockSentinelPort>;
}

/** The screen stays awake from Ride start while the Ride runs; Pause and Finish let it sleep. */
export function wantsWakeLock(phase: RidePhase | null): boolean {
  return phase === "waiting" || phase === "riding" || phase === "cooldown";
}

export interface ScreenWakeLock {
  /** Requests or releases the lock to match. Call again after the tab returns, to re-request a lock the browser released. */
  update(wanted: boolean): void;
  readonly held: boolean;
}

/**
 * Holds the screen wake lock while wanted. A refusal, or a browser without the
 * API (a null port), is reported once through `onError` and never blocks the Ride.
 */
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

/** A non-blocking warning while a Ride is in progress and its tab is not in front, or null. */
export function focusWarning(
  phase: RidePhase | null,
  focused: boolean,
): string | null {
  if (focused || phase === null || phase === "finished") return null;
  return "This tab is in the background. The browser may delay updates to the Turbo; the Workout clock stays correct. Bring the tab back to the front.";
}
