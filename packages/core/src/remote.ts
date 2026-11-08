/**
 * Remote input mapping. Turns raw gamepad state, sampled by the browser shell
 * each frame, into abstract inputs so other devices can be added later.
 * DOM-free: the shell reads the Gamepad API and passes plain snapshots in.
 */

export type RemoteInput =
  | "up"
  | "down"
  | "left"
  | "right"
  | "select"
  | "back"
  | "start"
  | "next"
  | "previous";

/** A fired input; `repeat` is true for the auto-repeat of a held direction, never for a fresh press. */
export interface RemotePress {
  readonly input: RemoteInput;
  readonly repeat: boolean;
}

/** The parts of a standard-mapping gamepad (Xbox) this layer reads. */
export interface GamepadSnapshot {
  readonly axes: readonly number[];
  readonly buttons: readonly boolean[];
}

type Direction = "up" | "down" | "left" | "right";

/** Standard mapping button indexes: A, B and the d-pad. */
const BUTTON_A = 0;
const BUTTON_B = 1;
const BUTTON_LB = 4;
const BUTTON_RB = 5;
const BUTTON_START = 9;
const DPAD: readonly (readonly [number, Direction])[] = [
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

/** The direction a stick is held in, or null inside the dead zone. Only the dominant axis counts. */
function stickDirection(x: number, y: number): Direction | null {
  if (Math.hypot(x, y) < STICK_DEAD_ZONE) return null;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? "left" : "right";
  return y < 0 ? "up" : "down";
}

function heldDirection(pad: GamepadSnapshot): Direction | null {
  for (const [index, direction] of DPAD)
    if (pad.buttons[index]) return direction;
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
  /** Like `poll`, but says which inputs are auto-repeats of a held direction. */
  pollPresses(pad: GamepadSnapshot | null, nowMs: number): RemotePress[];
}

export function createRemote(): Remote {
  let held: Direction | null = null;
  let nextRepeatAt = 0;
  const down = {
    select: false,
    back: false,
    start: false,
    next: false,
    previous: false,
  };
  const edges: readonly (readonly [keyof typeof down, number])[] = [
    ["select", BUTTON_A],
    ["back", BUTTON_B],
    ["start", BUTTON_START],
    ["next", BUTTON_RB],
    ["previous", BUTTON_LB],
  ];

  const pollPresses = (
    pad: GamepadSnapshot | null,
    nowMs: number,
  ): RemotePress[] => {
    const fired: RemotePress[] = [];
    const direction = pad ? heldDirection(pad) : null;
    if (direction !== held) {
      held = direction;
      if (direction) {
        fired.push({ input: direction, repeat: false });
        nextRepeatAt = nowMs + REPEAT_DELAY_MS;
      }
    } else if (direction && nowMs >= nextRepeatAt) {
      fired.push({ input: direction, repeat: true });
      nextRepeatAt = nowMs + REPEAT_INTERVAL_MS;
    }
    for (const [input, index] of edges) {
      const pressed = pad?.buttons[index] ?? false;
      if (pressed && !down[input]) fired.push({ input, repeat: false });
      down[input] = pressed;
    }
    return fired;
  };

  return {
    pollPresses,
    poll: (pad, nowMs) => pollPresses(pad, nowMs).map((p) => p.input),
  };
}
