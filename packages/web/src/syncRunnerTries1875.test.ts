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
  const waits: number[] = [];
  let calls = 0;
  const trigger = runner(
    {
      load: async () => signedIn,
      enabled: () => true,
      onApplied: () => {},
      wait: async (ms: number) => {
        waits.push(ms);
      },
    },
    {
      kind: "plans",
      sync: {
        sync: async () => answers[calls++] ?? false,
      },
      server: () => ({}),
    },
  );
  return { trigger, waits, calls: () => calls };
};

it("1875-S1 a sync that always fails is tried 3 times with waits of 5 s and 10 s", async () => {
  const w = start([]);
  await settle();
  expect(w.calls()).toBe(3);
  expect(w.waits).toEqual([5000, 10000]);
  expect(getSyncStatuses().plans.phase).toBe("failed");
});

it("1875-S2 a good sync stops the go and online starts a new one", async () => {
  const w = start([false, true, false, false, false]);
  await settle();
  expect(w.calls()).toBe(2);
  expect(w.waits).toEqual([5000]);
  expect(getSyncStatuses().plans.phase).toBe("synced");
  for (const h of listeners.get("online") ?? []) h();
  await settle();
  expect(w.calls()).toBe(5);
  expect(w.waits).toEqual([5000, 5000, 10000]);
});

it("1875-S3 the runner uses saveWithTries and the syncs keep no failure count or wait", () => {
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
  const runnerSrc = read("./syncRunner.ts");
  expect(runnerSrc).toContain("saveWithTries");
  expect(runnerSrc).not.toContain("busyFailures");
  for (const f of ["./syncRunner.ts", "./ridesSync.ts", "./settingsSync.ts"]) {
    expect(read(f)).not.toContain("retryInMs");
    expect(read(f)).not.toContain("let failures");
  }
});
