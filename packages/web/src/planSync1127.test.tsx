import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const mod = await import("./workoutSync.js");
const clear = (
  mod as {
    clearPlanSyncState?: (s: {
      removeItem(k: string): void;
      getItem(k: string): string | null;
      setItem(k: string, v: string): void;
    }) => void;
  }
).clearPlanSyncState;

const OLD_KEYS = [
  "records:plans",
  "records-outbox:plans.outbox",
  "records-confirmed:plans",
];

const fakeStorage = (seed: Record<string, string>) => {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

it("1127-S1 old Plan sync state is removed on load and other keys are kept", () => {
  const s = fakeStorage({
    "records:plans": JSON.stringify([
      { date: "2026-12-01", name: "Old", text: "-10m 75%", load: null, at: 1 },
    ]),
    "records-outbox:plans.outbox": "[]",
    "records-confirmed:plans": '{"2026-12-01":"x"}',
    "records:workouts": "[]",
    "turbo.other": "keep",
  });
  expect(typeof clear).toBe("function");
  clear?.(s);
  for (const k of OLD_KEYS) expect(s.getItem(k)).toBeNull();
  expect(s.getItem("turbo.other")).toBe("keep");
});

it("1127-S2 a Plan removed in the account does not come back: the app no longer runs Plan sync", () => {
  const s = fakeStorage({
    "records:plans": JSON.stringify([
      { date: "2026-12-02", name: "Gone", text: "-10m 75%", load: null, at: 1 },
    ]),
  });
  expect(typeof clear).toBe("function");
  clear?.(s);
  expect(s.getItem("records:plans")).toBeNull();
  const app = readFileSync(join(__dirname, "App.tsx"), "utf8");
  expect(app).not.toMatch(/startPlanSync\(/);
});
