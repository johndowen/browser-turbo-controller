import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { getSyncStatuses } from "./syncStatus.js";

const mod = await import("./syncRunner.js").catch(() => undefined);
const runner = mod?.runner;

type Handler = () => void;
const listeners = new Map<string, Handler[]>();
const on = (n: string, h: Handler) => {
  listeners.set(n, [...(listeners.get(n) ?? []), h]);
};
beforeEach(() => {
  listeners.clear();
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: on,
  });
  vi.stubGlobal("window", { addEventListener: on });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const signedIn: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "t",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};
const settle = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
};

const start = (answers: boolean[]) => {
  if (!runner) throw new Error("syncRunner.ts has no runner");
  let calls = 0;
  const trigger = runner(
    { load: async () => signedIn, enabled: () => true, onApplied: () => {} },
    {
      kind: "plans",
      sync: { sync: async () => answers[calls++] ?? false },
      server: () => ({}),
    },
  );
  return { trigger, calls: () => calls };
};
const spyMs = () => {
  const ms: number[] = [];
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(
    (f: () => void, m?: number) => {
      ms.push(m ?? 0);
      return real(f, m);
    },
  );
  return ms;
};

it("1975-S1 a sync that always fails is sent once and fails straight away", async () => {
  const ms = spyMs();
  const w = start([]);
  await settle();
  expect(w.calls()).toBe(1);
  expect(ms.every((m) => m < 5000)).toBe(true);
  const p = getSyncStatuses().plans;
  expect(p.phase).toBe("failed");
  expect(p.error).toBe(
    "Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.",
  );
});

it("1975-S2 online starts a new go that can succeed", async () => {
  const ms = spyMs();
  const w = start([false, true]);
  await settle();
  for (const h of listeners.get("online") ?? []) h();
  await settle();
  expect(w.calls()).toBe(2);
  expect(ms.every((m) => m < 5000)).toBe(true);
  expect(getSyncStatuses().plans.phase).toBe("synced");
});

it("1975-S3 the syncs keep no tries, failure count or wait", () => {
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
  const runnerSrc = read("./syncRunner.ts");
  expect(runnerSrc).not.toContain("saveWithTries");
  expect(runnerSrc).not.toContain("wait?:");
  for (const f of ["./syncRunner.ts", "./ridesSync.ts", "./settingsSync.ts"]) {
    expect(read(f)).not.toContain("busyFailures");
    expect(read(f)).not.toContain("retryInMs");
    expect(read(f)).not.toContain("let failures");
  }
});
