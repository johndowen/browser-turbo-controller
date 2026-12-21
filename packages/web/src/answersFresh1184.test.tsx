import { spawnSync } from "node:child_process";
import "fake-indexeddb/auto";
import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryObserver,
} from "@tanstack/react-query";
import {
  type FitnessDay,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAnswerClient,
  refetchOnFocus,
  refreshAnswers,
} from "./accountAnswers.js";
import * as fitnessModule from "./accountFitness.js";
import type { AuthClient } from "./auth.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { startRidesSync } from "./ridesSync.js";

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

type Handler = () => void;
const listeners = new Map<string, Handler[]>();
const on = (n: string, h: Handler) => {
  listeners.set(n, [...(listeners.get(n) ?? []), h]);
};
const off = (n: string, h: Handler) => {
  listeners.set(
    n,
    (listeners.get(n) ?? []).filter((x) => x !== h),
  );
};
const fire = (n: string) => {
  for (const h of listeners.get(n) ?? []) h();
};

beforeEach(() => {
  listeners.clear();
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: on,
    removeEventListener: off,
  });
  vi.stubGlobal("window", { addEventListener: on, removeEventListener: off });
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
});
afterEach(() => {
  vi.useRealTimers();
  focusManager.setEventListener(() => () => {});
  vi.unstubAllGlobals();
});

const fetches = () => {
  const urls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = String(url);
    urls.push(u);
    if (u.startsWith("/api/fitness"))
      return new Response(JSON.stringify({ days: [] }));
    if (init?.method === "PUT")
      return new Response(JSON.stringify({ ok: true, version: 1 }));
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  return { urls, fetcher };
};

const world = async (fetcher: typeof fetch) => {
  const client = createAnswerClient(async () => "tok", fetcher);
  client.setQueryData(["calendar", "2026-12-01", "2026-12-31"], {
    rides: [],
    plans: [],
  });
  client.setQueryData(["fitness"], []);
  const store = memoryRideFileStore();
  const sync = startRidesSync({
    store,
    device: await indexedDbDeviceStore<RideUpload>(),
    load: async () => ({ ...auth, token: async () => "tok" }),
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    answers: client,
  });
  return { client, store, sync };
};

const settle = async () => {
  for (let i = 0; i < 40; i++) {
    await vi.advanceTimersByTimeAsync(50);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
};

it("1184-S1 saving a Ride marks the Calendar and Fitness answers invalidated at once", async () => {
  const { client, sync } = await world(fetches().fetcher);
  const file = sync.rides.file("r1");
  file.append(JSON.stringify({ type: "start", ts: 1 }));
  expect(client.getQueryState(["fitness"])?.isInvalidated).toBe(false);
  file.append(JSON.stringify({ type: "finish", ts: 2 }));
  expect(client.getQueryState(["fitness"])?.isInvalidated).toBe(true);
  expect(
    client.getQueryState(["calendar", "2026-12-01", "2026-12-31"])
      ?.isInvalidated,
  ).toBe(true);
});

it("1184-S2 a Ride finishing its upload fetches the unmounted Fitness answer again", async () => {
  const api = fetches();
  const { sync } = await world(api.fetcher);
  const file = sync.rides.file("r1");
  file.append(JSON.stringify({ type: "start", ts: 1 }));
  file.append(JSON.stringify({ type: "finish", ts: 2 }));
  await settle();
  expect(
    api.urls.filter((u) => u.startsWith("/api/fitness")).length,
  ).toBeGreaterThan(0);
});

const staleWorld = async () => {
  const api = fetches();
  const client = createAnswerClient(async () => "tok", api.fetcher);
  refetchOnFocus();
  client.mount();
  client.setQueryData(["fitness"], [], { updatedAt: Date.now() - 120_000 });
  const unmount = new QueryObserver(client, {
    queryKey: ["fitness"],
  }).subscribe(() => {});
  await settle();
  client.setQueryData(["fitness"], [], { updatedAt: Date.now() - 120_000 });
  api.urls.length = 0;
  return { api, unmount };
};

it("1184-S3 a window focus fetches a stale mounted answer again", async () => {
  const { api, unmount } = await staleWorld();
  fire("focus");
  await settle();
  expect(api.urls.filter((u) => u.startsWith("/api/fitness"))).toHaveLength(1);
  unmount();
});

it("1184-S3 a stale mounted answer is fetched again when the browser comes back online", async () => {
  const { api, unmount } = await staleWorld();
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  expect(api.urls.filter((u) => u.startsWith("/api/fitness"))).toHaveLength(1);
  unmount();
});

it("1184-S4 a fresh mounted answer is not fetched again on focus or online", async () => {
  const api = fetches();
  const client = createAnswerClient(async () => "tok", api.fetcher);
  refetchOnFocus();
  client.mount();
  client.setQueryData(["fitness"], []);
  const unmount = new QueryObserver(client, {
    queryKey: ["fitness"],
  }).subscribe(() => {});
  await settle();
  api.urls.length = 0;
  fire("focus");
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  expect(api.urls).toEqual([]);
  unmount();
});

it("1184-S8 finishing a Ride while signed out waits on no network call", async () => {
  const api = fetches();
  const client = new QueryClient();
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device: await indexedDbDeviceStore<RideUpload>(),
    load: async () => ({ ...auth, user: () => null, token: async () => null }),
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => false,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    answers: client,
  });
  const file = sync.rides.file("r1");
  file.append(JSON.stringify({ type: "start", ts: 1 }));
  file.append(JSON.stringify({ type: "finish", ts: 2 }));
  await settle();
  expect(api.urls).toEqual([]);
});

it("1184-S7 the tests near the account cache and sync runner pass", () => {
  const run = spawnSync(
    "pnpm",
    [
      "exec",
      "vitest",
      "run",
      "src/accountCache1094.test.tsx",
      "src/accountPlans1096.test.tsx",
      "src/accountSettings1097.test.tsx",
      "src/accountWorkouts1095.test.tsx",
      "src/auth1180.test.tsx",
      "src/syncRunner1130.test.ts",
    ],
    { encoding: "utf8", timeout: 50_000, killSignal: "SIGKILL" },
  );
  expect(run.status, run.stdout + run.stderr).toBe(0);
}, 55_000);

const heldDays = Array.from({ length: 20 }, (_, i) => ({
  date: `2026-12-${String(i + 1).padStart(2, "0")}`,
  load: 0,
  fitness: 40,
  fatigue: 30,
  form: 10,
}));
const sinceWorld = () => {
  const urls: string[] = [];
  const fetcher: typeof fetch = async (url) => {
    urls.push(String(url));
    return new Response(
      JSON.stringify({
        days: [
          {
            date: "2026-12-21",
            load: 0,
            fitness: 40.5,
            fatigue: 30,
            form: 10.5,
          },
        ],
      }),
    );
  };
  const client = createAnswerClient(async () => "tok", fetcher);
  client.setQueryData(["fitness"], heldDays);
  return { urls, client };
};

it("1646-S1 the held Fitness days stay and only the days after the newest are asked for", async () => {
  const { urls, client } = sinceWorld();
  const answer = await client.fetchQuery<FitnessDay[]>({
    queryKey: ["fitness"],
    staleTime: 0,
  });
  expect(urls).toEqual(["/api/fitness?since=2026-12-20"]);
  expect(answer).toHaveLength(21);
  expect(answer[0]).toEqual(heldDays[0]);
  expect(answer[19]).toEqual(heldDays[19]);
  expect(answer[20]).toEqual({
    date: "2026-12-21",
    load: 0,
    fitness: 40.5,
    fatigue: 30,
    form: 10.5,
  });
});

it("1646-S2 a saved or removed Ride makes the next Fitness fetch ask for every day", async () => {
  const { urls, client } = sinceWorld();
  await client.fetchQuery({ queryKey: ["fitness"], staleTime: 0 });
  refreshAnswers(client);
  await client.fetchQuery({ queryKey: ["fitness"] });
  expect(urls).toEqual(["/api/fitness?since=2026-12-20", "/api/fitness"]);
  expect(client.getQueryData(["fitness"])).toHaveLength(1);
});

describe("1648 the Fitness query every screen runs", () => {
  const setup = (held: boolean) => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(
        JSON.stringify({
          days: [
            {
              date: "2026-12-21",
              load: 0,
              fitness: 40.5,
              fatigue: 30,
              form: 10.5,
            },
          ],
        }),
      );
    };
    const client = new QueryClient();
    if (held) client.setQueryData(["fitness"], heldDays);
    return { urls, client, fetcher };
  };
  const run = (c: QueryClient, f: typeof fetch) =>
    c.fetchQuery({
      ...fitnessModule.fitnessQuery(c, async () => "tok", f),
      staleTime: 0,
    });

  it("1648-S1 a held Fitness answer is asked for only the days after the newest", async () => {
    const { urls, client, fetcher } = setup(true);
    expect(typeof fitnessModule.fitnessQuery).toBe("function");
    const answer = await run(client, fetcher);
    expect(urls).toEqual(["/api/fitness?since=2026-12-20"]);
    expect(answer).toHaveLength(21);
    expect(answer[0]).toEqual(heldDays[0]);
    expect(answer[19]).toEqual(heldDays[19]);
    expect(answer[20]?.date).toBe("2026-12-21");
  });

  it("1648-S2 a saved or removed Ride makes the next Fitness query ask for every day", async () => {
    const { urls, client, fetcher } = setup(true);
    expect(typeof fitnessModule.fitnessQuery).toBe("function");
    await run(client, fetcher);
    refreshAnswers(client);
    await run(client, fetcher);
    expect(urls).toEqual(["/api/fitness?since=2026-12-20", "/api/fitness"]);
    expect(client.getQueryData(["fitness"])).toHaveLength(1);
  });

  it("1648-S3 with no held days the Fitness query asks for every day", async () => {
    const { urls, client, fetcher } = setup(false);
    expect(typeof fitnessModule.fitnessQuery).toBe("function");
    const answer = await run(client, fetcher);
    expect(urls).toEqual(["/api/fitness"]);
    expect(answer).toHaveLength(1);
  });
});

describe("1650 the Fitness full-ask mark while a fetch waits", () => {
  it("1650-S1 a second ask while the first fetch waits for the token still asks for every day", async () => {
    let open: () => void = () => {};
    const gate = new Promise<void>((r) => {
      open = r;
    });
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(
        JSON.stringify({
          days: [
            { date: "2026-12-21", load: 50, fitness: 41, fatigue: 35, form: 6 },
          ],
        }),
      );
    };
    const client = createAnswerClient(async () => {
      await gate;
      return "tok";
    }, fetcher);
    const held: FitnessDay[] = Array.from({ length: 20 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      load: 0,
      fitness: 40,
      fatigue: 30,
      form: 10,
    }));
    client.setQueryData(["fitness"], held);
    refreshAnswers(client);
    fitnessModule.fullNext.add(client);
    const again = client.invalidateQueries({
      queryKey: ["fitness"],
      refetchType: "all",
    });
    open();
    await again;
    expect(urls).toEqual(["/api/fitness", "/api/fitness"]);
    expect(client.getQueryData(["fitness"])).toEqual([
      { date: "2026-12-21", load: 50, fitness: 41, fatigue: 35, form: 6 },
    ]);
  });
});

describe("1656 a saved Ride's day starts the Fitness ask", () => {
  const setup = (offline: () => boolean) => {
    const calls: string[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      const u = String(url);
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (u.startsWith("/api/fitness"))
        return new Response(
          JSON.stringify({
            days: [
              {
                date: "2026-12-10",
                load: 30,
                fitness: 41,
                fatigue: 35,
                form: 6,
              },
            ],
          }),
        );
      if (u.startsWith("/api/records-rides") && offline())
        return new Response("no", { status: 503 });
      if (init?.method === "PUT")
        return new Response(JSON.stringify({ ok: true, version: 1 }));
      return new Response(
        JSON.stringify({ rides: [], deleted: [], cursor: 1 }),
      );
    };
    return { calls, fetcher };
  };
  const ride = (sync: Awaited<ReturnType<typeof world>>["sync"]) => {
    let now = Date.parse("2026-12-10T08:00:00Z");
    const turbo = simulatedTurbo();
    const r = Ride.start({
      name: "r1",
      text: "Warmup\n-2m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: sync.rides.file("r1"),
    });
    if (!r.ok) throw new Error(r.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 30; i++) {
      now += 1000;
      r.ride.tick();
    }
    r.ride.finish();
  };
  const SINCE = "GET /api/fitness?since=2026-12-09";

  it("1656-S4 a saved Ride's upload and refresh ask only from the day before its day", async () => {
    const api = setup(() => false);
    const { client, sync } = await world(api.fetcher);
    await settle();
    client.setQueryData(["fitness"], heldDays);
    api.calls.length = 0;
    ride(sync);
    await settle();
    expect(api.calls).not.toContain("GET /api/fitness");
    expect(api.calls.find((c) => c.startsWith("GET /api/fitness"))).toBe(SINCE);
    const put = api.calls.indexOf("PUT /api/records-rides");
    expect(put).toBeGreaterThanOrEqual(0);
    expect(api.calls.indexOf(SINCE, put)).toBeGreaterThan(put);
  });

  it("1656-S5 a Ride uploaded after being offline asks from its day", async () => {
    let offline = true;
    const api = setup(() => offline);
    const { client, sync } = await world(api.fetcher);
    await settle();
    client.setQueryData(["fitness"], heldDays);
    api.calls.length = 0;
    ride(sync);
    await settle();
    offline = false;
    sync.trigger(true);
    await settle();
    const put = api.calls.indexOf("PUT /api/records-rides");
    expect(put).toBeGreaterThanOrEqual(0);
    expect(api.calls.indexOf(SINCE, put)).toBeGreaterThan(put);
  });
});

describe("1658 opening the app with nothing changed asks after the newest day", () => {
  const held: FitnessDay[] = Array.from({ length: 20 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, "0")}`,
    load: 0,
    fitness: 40,
    fatigue: 30,
    form: 10,
  }));
  const open = async (changes: object) => {
    const calls: string[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      const u = String(url);
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (u.startsWith("/api/fitness"))
        return new Response(JSON.stringify({ days: [] }));
      if (init?.method === "PUT")
        return new Response(JSON.stringify({ ok: true, version: 1 }));
      return new Response(JSON.stringify(changes));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(["fitness"], held);
    globalThis.indexedDB = new IDBFactory();
    startRidesSync({
      store: memoryRideFileStore(),
      device: await indexedDbDeviceStore<RideUpload>(),
      load: async () => ({ ...auth, token: async () => "tok" }),
      fetcher,
      onApplied: () => {},
      enabled: () => true,
      signInWaitMs: () => 1000,
      timeoutMs: 10_000,
      answers: client,
    });
    await settle();
    return calls.filter((c) => c.startsWith("GET /api/fitness"));
  };
  const none = { rides: [], deleted: [], cursor: 1 };

  it("1658-S1 the first sync with nothing changed asks only after the newest day", async () => {
    expect(await open(none)).toEqual(["GET /api/fitness?since=2026-12-20"]);
  });

  it("1658-S2 a change on the account still asks for every day", async () => {
    const a = await open(none);
    const b = await open({
      rides: [
        {
          id: "r9",
          startedAt: Date.parse("2026-12-05T08:00:00Z"),
          durationSeconds: 3600,
          load: 50,
          source: "recorded",
          name: "r9",
          version: 1,
        },
      ],
      deleted: [],
      cursor: 2,
    });
    const c = await open({ rides: [], deleted: ["r9"], cursor: 2 });
    expect(a).toEqual(["GET /api/fitness?since=2026-12-20"]);
    expect(b).toEqual(["GET /api/fitness?since=2026-12-04"]);
    expect(c).toEqual(["GET /api/fitness"]);
  });
});

describe("1661 opening the app after another device saved a Ride", () => {
  const held: FitnessDay[] = Array.from({ length: 20 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, "0")}`,
    load: 0,
    fitness: 40,
    fatigue: 30,
    form: 10,
  }));
  const mk = (id: string, day: string) => ({
    id,
    startedAt: Date.parse(`${day}T08:00:00Z`),
    durationSeconds: 3600,
    load: 50,
    source: "recorded",
    name: id,
    version: 1,
  });
  const open = async (rides: object[]) => {
    const calls: string[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      const u = String(url);
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (u.startsWith("/api/fitness"))
        return new Response(JSON.stringify({ days: [] }));
      if (init?.method === "PUT")
        return new Response(JSON.stringify({ ok: true, version: 1 }));
      return new Response(JSON.stringify({ rides, deleted: [], cursor: 2 }));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(["fitness"], held);
    globalThis.indexedDB = new IDBFactory();
    startRidesSync({
      store: memoryRideFileStore(),
      device: await indexedDbDeviceStore<RideUpload>(),
      load: async () => ({ ...auth, token: async () => "tok" }),
      fetcher,
      onApplied: () => {},
      enabled: () => true,
      signInWaitMs: () => 1000,
      timeoutMs: 10_000,
      answers: client,
    });
    await settle();
    return calls.filter((c) => c.startsWith("GET /api/fitness"));
  };

  it("1661-S1 a Ride another device saved makes the first sync ask from its day", async () => {
    expect(await open([mk("r9", "2026-12-05")])).toEqual([
      "GET /api/fitness?since=2026-12-04",
    ]);
  });

  it("1661-S2 two Rides from another device ask from the earliest day", async () => {
    expect(
      await open([mk("r7", "2026-12-12"), mk("r8", "2026-12-07")]),
    ).toEqual(["GET /api/fitness?since=2026-12-06"]);
  });
});
