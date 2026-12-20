import type { StoredWorkout } from "@turbo/core";
import { describe, expect, it } from "vitest";

const loaded = await import("./workoutsHandover.js").catch(() => undefined);
const send = loaded?.sendMissingWorkoutsOnce;

const a = { id: "a", name: "A", text: "10min 100%" };
const b = { id: "b", name: "B", text: "5min 90%" };
const KEY = "turbo.workoutsSent";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}
function recorder(fail?: Error) {
  const calls: StoredWorkout[] = [];
  return {
    calls,
    save: async (w: StoredWorkout) => {
      calls.push(w);
      if (fail) throw fail;
    },
  };
}
type Options = Parameters<
  typeof import("./workoutsHandover.js").sendMissingWorkoutsOnce
>[0];
const run = (o: Omit<Options, "key">): Promise<number | undefined> =>
  send?.({ key: KEY, ...o }) ?? Promise.resolve(undefined);

describe("1616 sendMissingWorkoutsOnce", () => {
  it("1616-S1 sends only the Workouts the account lacks", async () => {
    const r = recorder();
    const n = await run({
      device: [a, b],
      account: [{ ...b, text: "20min 80%" }],
      save: r.save,
      storage: memory(),
    });
    expect(r.calls).toEqual([a]);
    expect(n).toBe(1);
  });
  it("1616-S2 sends nothing once the key holds 1", async () => {
    const r = recorder();
    const n = await run({
      device: [a, b],
      account: [{ ...b, text: "20min 80%" }],
      save: r.save,
      storage: memory({ [KEY]: "1" }),
    });
    expect(r.calls).toEqual([]);
    expect(n).toBe(0);
  });
  it("1616-S3 a failed save rejects and leaves the key unset", async () => {
    const r = recorder(new Error("Needs a connection to save"));
    const s = memory();
    const result = await run({
      device: [a],
      account: [],
      save: r.save,
      storage: s,
    }).then(
      () => "resolved",
      (e: Error) => e.message,
    );
    expect(result).toBe("Needs a connection to save");
    expect(s.getItem(KEY)).toBeNull();
  });
  it("1616-S4 sends in device order and sets the key", async () => {
    const r = recorder();
    const s = memory();
    const n = await run({
      device: [a, b],
      account: [],
      save: r.save,
      storage: s,
    });
    expect(r.calls).toEqual([a, b]);
    expect(n).toBe(2);
    expect(s.getItem(KEY)).toBe("1");
  });
});
