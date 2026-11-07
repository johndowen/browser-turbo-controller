/**
 * Remote input mapping. Turns raw gamepad state, sampled by the browser shell
 * each frame, into abstract inputs so other devices can be added later.
 * DOM-free: the shell reads the Gamepad API and passes plain snapshots in.
 */

export type RemoteInput = "up" | "down" | "left" | "right" | "select" | "back";

/** The parts of a standard-mapping gamepad (Xbox) this layer reads. */
export interface GamepadSnapshot {
  readonly axes: readonly number[];
  readonly buttons: readonly boolean[];
}

/** Standard mapping button indexes: A, B and the d-pad. */
const BUTTON_A = 0;
const BUTTON_B = 1;
const DPAD: readonly (readonly [number, RemoteInput])[] = [
  [12, "up"],
  [13, "down"],
  [14, "left"],
  [15, "right"],
];

/** Stick deflection below this is drift and is ignored. */
export const STICK_DEAD_ZONE = 0.4;
/** First repeat of a held direction, then one per interval. */
export const REPEAT_DELAY_MS = 400;
export const REPEAT_INTERVAL_MS = 120;

type Direction = "up" | "down" | "left" | "right";

/** The direction a stick is held in, or null inside the dead zone. Only the dominant axis counts. */
function stickDirection(x: number, y: number): Direction | null {
  if (Math.hypot(x, y) < STICK_DEAD_ZONE) return null;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? "left" : "right";
  return y < 0 ? "up" : "down";
}

function heldDirection(pad: GamepadSnapshot): Direction | null {
  for (const [index, direction] of DPAD) if (pad.buttons[index]) return direction as Direction;
  return stickDirection(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
}

export interface Remote {
  /**
   * Feed the current gamepad state (null when none is connected) at time
   * `nowMs`. Returns the inputs that fire now: a press fires at once, a held
   * direction repeats after a delay at a steady rate, and a late poll never
   * produces a burst.
   */
  poll(pad: GamepadSnapshot | null, nowMs: number): RemoteInput[];
}

export function createRemote(): Remote {
  let held: Direction | null = null;
  let nextRepeatAt = 0;
  let aDown = false;
  let bDown = false;

  return {
    poll(pad, nowMs) {
      const fired: RemoteInput[] = [];
      const direction = pad ? heldDirection(pad) : null;
      if (direction !== held) {
        held = direction;
        if (direction) {
          fired.push(direction);
          nextRepeatAt = nowMs + REPEAT_DELAY_MS;
        }
      } else if (direction && nowMs >= nextRepeatAt) {
        fired.push(direction);
        nextRepeatAt = nowMs + REPEAT_INTERVAL_MS;
      }

      const a = pad?.buttons[BUTTON_A] ?? false;
      const b = pad?.buttons[BUTTON_B] ?? false;
      if (a && !aDown) fired.push("select");
      if (b && !bDown) fired.push("back");
      aDown = a;
      bDown = b;
      return fired;
    },
  };
}
