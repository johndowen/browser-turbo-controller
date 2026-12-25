import type { Link } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { createRemoteHost } from "./remoteHost.js";
import {
  hostConfirmed,
  hostPairing,
  newSecret,
  type PairingStorage,
} from "./remotePairing.js";
import {
  getSyncStatuses,
  setSyncStatus,
  subscribeSyncStatus,
  syncNow,
  syncRidesNow,
} from "./syncStatus.js";

const mod = await import("./syncRunner.js").catch(() => undefined);
const runner = mod?.runner;

type Handler = () => void;
const listeners = new Map<string, Handler[]>();
const fire = (name: string) => {
  for (const h of listeners.get(name) ?? []) h();
};
const on = (n: string, h: Handler) => {
  listeners.set(n, [...(listeners.get(n) ?? []), h]);
};
beforeEach(() => {
  listeners.clear();
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: on,
  });
  vi.stubGlobal("window", { addEventListener: on });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const client = (token: () => Promise<string>): AuthClient => ({
  user: () => ({ id: "u1", name: null, email: null }),
  token,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
});

const start = (
  c: AuthClient,
  fetcher: typeof fetch,
  extra: { now?: () => number; timeoutMs?: number } = {},
) => {
  if (!runner) throw new Error("syncRunner.ts has no runner");
  return runner(
    {
      load: async () => c,
      fetcher,
      enabled: () => true,
      onApplied: () => {},
      signInWaitMs: () => 0,
      ...extra,
    },
    {
      kind: "plans",
      sync: {
        async sync(_user: string, server: () => Promise<Response>) {
          const r = await server();
          return r.ok;
        },
      },
      server: (_token: string, f: typeof fetch) => () =>
        f("/api/x", { headers: {} }),
    },
  );
};

const ok = () => new Response("{}", { status: 200 });
const flush = async () => {
  for (let i = 0; i < 100; i++) await Promise.resolve();
};
const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++)
    await new Promise((r) => setTimeout(r, 0));
};

const tokenWorld = (rejectFresh: number) => {
  let issued = 0;
  const seen: string[] = [];
  let rejects = rejectFresh;
  const fetcher: typeof fetch = async (_u, init) => {
    seen.push(new Headers(init?.headers).get("Authorization") ?? "");
    if (rejects > 0) {
      rejects--;
      return new Response("{}", { status: 401 });
    }
    return ok();
  };
  const c = client(async () => `tok${++issued}`);
  return { c, fetcher, seen, issued: () => issued };
};

it("1130-S3 each request carries the current token and a 401 on a fresh token asks once more, then stops", async () => {
  const a = tokenWorld(0);
  start(a.c, a.fetcher);
  await until(() => getSyncStatuses().plans.phase === "synced");
  expect(getSyncStatuses().plans.phase).toBe("synced");
  expect(a.seen).not.toContain("Bearer tok1");
  expect(a.issued()).toBeGreaterThanOrEqual(a.seen.length + 1);

  const once = tokenWorld(1);
  start(once.c, once.fetcher);
  await until(() => once.seen.length >= 2);
  expect(once.seen[0]).not.toBe(once.seen[1]);
  await until(() => getSyncStatuses().plans.phase === "synced");
  expect(getSyncStatuses().plans.phase).toBe("synced");

  const twice = tokenWorld(1000);
  start(twice.c, twice.fetcher);
  await until(() => getSyncStatuses().plans.phase === "failed");
  expect(getSyncStatuses().plans.error).toBe(
    "The server did not accept your sign-in. Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.",
  );
});

const LONG = 4000;
const backoffWorld = (answers: Response[]) => {
  const queue = [...answers];
  let requests = 0;
  const waits: { ms: number; run: () => void }[] = [];
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(
    (fn: () => void, ms?: number) => {
      if ((ms ?? 0) > LONG) {
        waits.push({ ms: ms ?? 0, run: fn });
        return real(() => undefined, 0);
      }
      return real(fn, ms);
    },
  );
  start(
    client(async () => "tok"),
    async () => {
      requests++;
      return queue.shift() ?? ok();
    },
    { timeoutMs: LONG },
  );
  return { waits, requests: () => requests };
};
const busy = () =>
  new Response(JSON.stringify({ error: "storage-unavailable" }), {
    status: 503,
  });

it("1130-S4 a failing sync is sent once, storage-unavailable is said plainly, and Sync starts a new go at once", async () => {
  const w = backoffWorld([busy(), new Response("{}", { status: 429 })]);
  await until(() => getSyncStatuses().plans.phase === "failed");
  await flush();
  expect(getSyncStatuses().plans.error).toBe(
    "Your account storage is unavailable. New Rides stay on this device and will upload later. Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.",
  );
  expect(w.waits).toEqual([]);
  expect(w.requests()).toBe(1);

  syncNow();
  await until(() => w.requests() >= 2);
  expect(w.requests()).toBe(2);
});

it("1130-S5 focus and visibility within 5 minutes are skipped, and load, a change, Sync and online sync at once", async () => {
  let clock = 1_000_000;
  let calls = 0;
  const trigger = start(
    client(async () => "t"),
    async () => {
      calls++;
      return ok();
    },
    { now: () => clock },
  );
  await flush();
  const first = calls;
  expect(first).toBeGreaterThan(0);
  clock += 299_000;
  fire("focus");
  fire("visibilitychange");
  await flush();
  expect(calls).toBe(first);
  trigger?.();
  await flush();
  const afterPress = calls;
  expect(afterPress).toBeGreaterThan(first);
  clock += 1_000;
  fire("online");
  await flush();
  expect(calls).toBeGreaterThan(afterPress);
  const afterOnline = calls;
  clock += 301_000;
  fire("focus");
  await flush();
  expect(calls).toBeGreaterThan(afterOnline);
});

const OLD = [
  "records:workouts",
  "records-outbox:workouts.outbox",
  "records-confirmed:workouts",
  "records:plans",
  "records-outbox:plans.outbox",
  "records-confirmed:plans",
];

it("1130-S6 clearWorkoutSyncState and clearPlanSyncState remove old state and keep other keys", () => {
  const m = new Map<string, string>(OLD.map((k) => [k, "[]"]));
  m.set("turbo.other", "keep");
  const s = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
  expect(mod?.clearWorkoutSyncState).toBeTypeOf("function");
  mod?.clearWorkoutSyncState(s);
  mod?.clearPlanSyncState(s);
  for (const k of OLD) expect(s.getItem(k)).toBeNull();
  expect(s.getItem("turbo.other")).toBe("keep");
});

const memoryStorage = (): PairingStorage => {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

it("1130-S7 a paired host off Devices and Ride makes no handshake link, and does on Devices", () => {
  expect(runner).toBeTypeOf("function");
  const storage = memoryStorage();
  const pairing = hostPairing(() => storage);
  const secret = newSecret();
  pairing.write(secret);
  const made: string[] = [];
  const host = createRemoteHost({
    pairing,
    confirmed: hostConfirmed(() => storage),
    makeLink(s) {
      made.push(s);
      const link: Link = {
        connect: () => {},
        close: () => {},
        send: () => {},
        state: () => "waiting",
        onState: () => () => {},
        onMessage: () => () => {},
      };
      return link;
    },
  });
  host.needed(false);
  host.start();
  expect(made).toEqual([]);
  host.needed(true);
  expect(made).toEqual([secret]);
});

it("1130-S1 no file in packages/web/src defines or imports startWorkoutSync or startPlanSync, and workoutSync.ts is gone", async () => {
  const { readdirSync, readFileSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const files = readdirSync(__dirname).filter(
    (f) => /\.tsx?$/.test(f) && !f.startsWith("syncRunner1130"),
  );
  const hits = files.filter((f) =>
    /startWorkoutSync|startPlanSync/.test(
      readFileSync(join(__dirname, f), "utf8"),
    ),
  );
  expect(hits).toEqual([]);
  expect(existsSync(join(__dirname, "workoutSync.ts"))).toBe(false);
});

it("1130-S2 syncRunner.ts exports the shared runner pieces and ridesSync and App import them from it", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  expect(mod?.runner).toBeTypeOf("function");
  expect(mod?.isOutboxDelete).toBeTypeOf("function");
  expect(mod?.readList).toBeTypeOf("function");
  expect(mod?.readSnapshot).toBeTypeOf("function");
  expect(mod?.writeJson).toBeTypeOf("function");
  expect(mod?.clearWorkoutSyncState).toBeTypeOf("function");
  expect(mod?.clearPlanSyncState).toBeTypeOf("function");
  for (const f of ["ridesSync.ts", "App.tsx"]) {
    const src = readFileSync(join(__dirname, f), "utf8");
    expect(src, f).toContain('"./syncRunner.js"');
    expect(src, f).not.toContain("workoutSync.js");
  }
});

const keptSuites = async (names: string[]) => {
  const { existsSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  for (const n of names) {
    expect(existsSync(join(__dirname, n)), n).toBe(true);
    expect(readFileSync(join(__dirname, n), "utf8"), n).not.toContain(
      "workoutSync.js",
    );
  }
};

it("1130-S8 the Rides sync suites stay in place, unchanged, and no longer touch workoutSync", async () => {
  await keptSuites([
    "ridesBackup.test.ts",
    "ridesDelete.test.ts",
    "ridesDeleteKept1123.test.tsx",
    "ridesImport.test.ts",
    "ridesIntervals.test.ts",
    "ridesModuleSync.test.ts",
    "ridesOutbox1098.test.tsx",
    "ridesOutboxKept1098.test.tsx",
    "ridesRecord.test.ts",
  ]);
});

const noUser = () => {
  let checks = 0;
  const c: AuthClient = {
    ...client(async () => "t"),
    user: () => {
      checks++;
      return null;
    },
  };
  return { c, checks: () => checks };
};

it("1807-S1 a runner with no user checks 3 times, leaves no timer and says not signed in", async () => {
  vi.useFakeTimers();
  try {
    const n = noUser();
    start(n.c, async () => ok());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(n.checks()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
    expect(getSyncStatuses().plans?.error).toBe(
      "You are not signed in on this device.",
    );
  } finally {
    vi.useRealTimers();
  }
});

it("1807-S2 coming back online restarts the 3 checks", async () => {
  vi.useFakeTimers();
  try {
    const n = noUser();
    start(n.c, async () => ok());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(n.checks()).toBe(3);
    fire("online");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(n.checks()).toBe(6);
  } finally {
    vi.useRealTimers();
  }
});

const deferred = () => {
  let resolve: (v: boolean) => void = () => {};
  const promise = new Promise<boolean>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const gate = (later: boolean) => {
  const first = deferred();
  let calls = 0;
  let running = 0;
  let maxRunning = 0;
  const syncFn = async () => {
    calls++;
    running++;
    maxRunning = Math.max(maxRunning, running);
    try {
      return calls === 1 ? await first.promise : later;
    } finally {
      running--;
    }
  };
  const trigger = runner?.(
    {
      load: async () => client(async () => "t"),
      enabled: () => true,
      onApplied: () => {},
    },
    {
      kind: "plans",
      sync: { sync: syncFn },
      server: () => undefined,
    },
  );
  return { first, trigger, calls: () => calls, max: () => maxRunning };
};

it("1895-S1 triggers during a go give one follow-up go and never overlap", async () => {
  const g = gate(true);
  await flush();
  g.trigger?.();
  g.trigger?.();
  await flush();
  expect(g.calls()).toBe(1);
  g.first.resolve(true);
  await until(() => g.calls() >= 2);
  await flush();
  expect(g.calls()).toBe(2);
  expect(g.max()).toBe(1);
});

it("1895-S2 a trigger during a failing go gives one more go of one send", async () => {
  const g = gate(false);
  await flush();
  g.trigger?.();
  g.first.resolve(false);
  await until(() => g.calls() >= 2);
  await flush();
  expect(g.calls()).toBe(2);
  expect(g.max()).toBe(1);
});

const failing = (fetcher?: typeof fetch) => {
  setSyncStatus("plans", { phase: "never", error: null });
  const errors: (string | null)[] = [];
  const unsub = subscribeSyncStatus(() =>
    errors.push(getSyncStatuses().plans.error),
  );
  runner?.(
    {
      load: async () => client(async () => "t"),
      enabled: () => true,
      onApplied: () => {},
      ...(fetcher ? { fetcher } : {}),
    },
    {
      kind: "plans",
      sync: {
        async sync(_u: string, s: () => Promise<Response> | undefined) {
          const r = await s();
          return r ? r.ok : false;
        },
      },
      server: (_t: string, f: typeof fetch) =>
        fetcher ? () => f("/api/x", { headers: {} }) : () => undefined,
    },
  );
  return { errors, unsub };
};

it("1895-S3 after the last try the message says the change is waiting", async () => {
  const w = failing();
  await until(
    () =>
      getSyncStatuses().plans.error ===
      "Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.",
  );
  w.unsub();
  expect(w.errors).toContain(
    "Some changes could not be sent yet. Trying again.",
  );
  expect(w.errors.at(-1)).toBe(
    "Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.",
  );
  expect(getSyncStatuses().plans.phase).toBe("failed");
});

it("1895-S4 a server error is named before the waiting message", async () => {
  const w = failing(async () => new Response("{}", { status: 500 }));
  await until(() => !!getSyncStatuses().plans.error?.includes("waiting"));
  w.unsub();
  expect(getSyncStatuses().plans.error).toBe(
    "The server had a problem (error 500). Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.",
  );
});

const ridesRunner = (c: AuthClient, sync: (u: string) => Promise<boolean>) => {
  if (!runner) throw new Error("syncRunner.ts has no runner");
  return runner(
    {
      load: async () => c,
      fetcher: fetch,
      enabled: () => true,
      onApplied: () => {},
      signInWaitMs: () => 0,
    },
    { kind: "rides", sync: { sync }, server: () => undefined },
  );
};

it("2003-S1 a failing Rides sync says when waiting Rides are sent next", async () => {
  ridesRunner(
    client(async () => "t"),
    async () => false,
  );
  const text =
    "Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.";
  expect(await syncRidesNow()).toEqual({ ok: false, reason: text });
  expect(getSyncStatuses().rides.error).toBe(text);
});

it("1928-S2 a runner with no signed-in user answers that the Rider is not signed in", async () => {
  ridesRunner(
    {
      ...client(async () => "t"),
      user: () => null,
      token: async () => null,
    },
    async () => true,
  );
  expect(await syncRidesNow()).toEqual({
    ok: false,
    reason: "You are not signed in on this device.",
  });
});

it("1928-S3 syncRidesNow during a run waits for the next whole run", async () => {
  const gates: ((v: boolean) => void)[] = [];
  ridesRunner(
    client(async () => "t"),
    () => new Promise<boolean>((r) => void gates.push(r)),
  );
  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  await flush();
  expect(gates).toHaveLength(1);
  let answer: unknown;
  void syncRidesNow().then((v) => {
    answer = v;
  });
  await flush();
  gates[0]?.(true);
  await flush();
  expect(gates).toHaveLength(2);
  expect(answer).toBeUndefined();
  gates[1]?.(true);
  await flush();
  expect(answer).toEqual({ ok: true });
});
