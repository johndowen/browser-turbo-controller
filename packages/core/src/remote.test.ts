// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Mapping from raw gamepad state to abstract Remote inputs, no browser needed.
import { describe, expect, it } from "vitest";
import {
  createRemote,
  type GamepadSnapshot,
  REPEAT_DELAY_MS,
  REPEAT_INTERVAL_MS,
} from "./index.js";

const idle: GamepadSnapshot = {
  axes: [0, 0, 0, 0],
  buttons: Array(17).fill(false),
};
const withButton = (index: number): GamepadSnapshot => ({
  axes: idle.axes,
  buttons: idle.buttons.map((_, i) => i === index),
});
const stick = (x: number, y: number): GamepadSnapshot => ({
  axes: [x, y, 0, 0],
  buttons: idle.buttons,
});

describe("Remote gamepad mapping", () => {
  it("maps d-pad buttons to directions", () => {
    for (const [button, input] of [
      [12, "up"],
      [13, "down"],
      [14, "left"],
      [15, "right"],
    ] as const) {
      expect(createRemote().poll(withButton(button), 0)).toEqual([input]);
    }
  });

  it("maps the left stick to directions", () => {
    expect(createRemote().poll(stick(-0.9, 0.1), 0)).toEqual(["left"]);
    expect(createRemote().poll(stick(0.9, 0.1), 0)).toEqual(["right"]);
    expect(createRemote().poll(stick(0.1, -0.9), 0)).toEqual(["up"]);
    expect(createRemote().poll(stick(0.1, 0.9), 0)).toEqual(["down"]);
  });

  it("maps A to select and B to back, once per press", () => {
    const remote = createRemote();
    expect(remote.poll(withButton(0), 0)).toEqual(["select"]);
    expect(remote.poll(withButton(0), 16)).toEqual([]);
    expect(remote.poll(idle, 32)).toEqual([]);
    expect(remote.poll(withButton(1), 48)).toEqual(["back"]);
    expect(remote.poll(withButton(1), 64)).toEqual([]);
  });

  it("ignores stick drift inside the dead zone", () => {
    const remote = createRemote();
    for (let t = 0; t < 5000; t += 16)
      expect(remote.poll(stick(0.25, -0.2), t)).toEqual([]);
  });

  it("repeats a held direction after a delay at a steady rate without skipping", () => {
    const remote = createRemote();
    const times: number[] = [];
    for (let t = 0; t <= 1000; t += 16)
      if (remote.poll(withButton(13), t).length > 0) times.push(t);
    expect(times[0]).toBe(0);
    expect(times[1]).toBeGreaterThanOrEqual(REPEAT_DELAY_MS);
    expect(times[1]).toBeLessThan(REPEAT_DELAY_MS + 16);
    const gaps = times.slice(2).map((t, i) => t - times[i + 1]!);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(REPEAT_INTERVAL_MS);
      expect(gap).toBeLessThan(REPEAT_INTERVAL_MS + 16);
    }
  });

  it("fires one input, not a burst, when a poll arrives late", () => {
    const remote = createRemote();
    remote.poll(withButton(13), 0);
    expect(remote.poll(withButton(13), 5000)).toEqual(["down"]);
    expect(remote.poll(withButton(13), 5016)).toEqual([]);
  });

  it("restarts the repeat delay when the direction changes or is released", () => {
    const remote = createRemote();
    remote.poll(withButton(13), 0);
    expect(remote.poll(withButton(12), 100)).toEqual(["up"]);
    expect(remote.poll(withButton(12), 100 + REPEAT_DELAY_MS - 1)).toEqual([]);
    remote.poll(idle, 600);
    expect(remote.poll(withButton(12), 616)).toEqual(["up"]);
  });

  it("treats a missing gamepad as no input", () => {
    expect(createRemote().poll(null, 0)).toEqual([]);
  });
});
