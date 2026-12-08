import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { clearWorkoutSyncState } from "./workoutSync.js";

const OLD_KEYS = [
  "records:workouts",
  "records-outbox:workouts.outbox",
  "records-confirmed:workouts",
];

const fakeStorage = (seed: Record<string, string>) => {
  const m = new Map(Object.entries(seed));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

it("1099-S1 old Workout sync state is removed on load and plan sync state is kept", () => {
  const s = fakeStorage({
    "records:workouts": JSON.stringify([
      { id: "w1", name: "Old", text: "-10m 75%", at: 1 },
    ]),
    "records-outbox:workouts.outbox": "[]",
    "records-confirmed:workouts": '{"w1":"x"}',
    "records:plans": "[]",
    "turbo.other": "keep",
  });
  clearWorkoutSyncState(s);
  for (const k of OLD_KEYS) expect(s.getItem(k)).toBeNull();
  expect(s.getItem("records:plans")).toBe("[]");
  expect(s.getItem("turbo.other")).toBe("keep");
});

it("1099-S2 a Workout deleted in the account does not come back: the app no longer runs Workout sync", () => {
  const s = fakeStorage({
    "records:workouts": JSON.stringify([
      { id: "gone", name: "Deleted", text: "-10m 75%", at: 1 },
    ]),
  });
  clearWorkoutSyncState(s);
  expect(s.getItem("records:workouts")).toBeNull();
  const app = readFileSync(join(__dirname, "App.tsx"), "utf8");
  expect(app).not.toMatch(/startWorkoutSync\(/);
});
