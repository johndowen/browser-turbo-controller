import "fake-indexeddb/auto";
import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAnswerClient } from "./accountAnswers.js";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";
import { getSyncStatuses, syncRidesNow } from "./syncStatus.js";

const { retryWaitingRides } = await import("./ridesSync.js");

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

beforeEach(() => {
  const none = () => {};
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: none,
    removeEventListener: none,
  });
  vi.stubGlobal("window", {
    addEventListener: none,
    removeEventListener: none,
  });
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = async () => {
  for (let i = 0; i < 40; i++) {
    await vi.advanceTimersByTimeAsync(50);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
};

it("1487-S3 a finished Ride is the first request, sent before the deletions feed", async () => {
  const calls: string[] = [];
  const bodies: { id?: string }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${String(url)}`);
    if (method === "PUT") {
      bodies.push({ id: JSON.parse(String(init?.body)).id });
      return new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await settle();
  calls.length = 0;
  bodies.length = 0;
  let now = Date.parse("2026-12-05T08:00:00Z");
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: "new",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: sync.rides.file("new"),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
  await settle();
  expect(calls[0]).toBe("PUT /api/records-rides");
  expect(bodies[0]?.id).toBe("new");
});

it("1870-S3 a Ride the account keeps refusing is sent once in a sync go, with backoff between the go's tries, then waits unchanged", async () => {
  const puts: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      const body: { id: string } = JSON.parse(String(init?.body));
      const id = body.id;
      puts.push(id);
      return id === "bad"
        ? new Response("{}", { status: 503 })
        : new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const files = memoryRideFileStore();
  for (const id of ["bad", "good"]) {
    let now = Date.parse("2026-12-05T08:00:00Z");
    const turbo = simulatedTurbo();
    const r = Ride.start({
      name: id,
      text: "Warmup\n-2m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: files.file(id),
    });
    if (!r.ok) throw new Error(r.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 30; i++) {
      now += 1000;
      r.ride.tick();
    }
    r.ride.finish();
  }
  const device = memoryDeviceStore<RideUpload>();
  const entry = (id: string) => ({ id, failures: 0, lastTriedAt: 0 });
  await device.outbox.save("rides.sendQueue", [entry("bad"), entry("good")]);
  startRidesSync({
    store: files,
    device,
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await settle();
  expect(puts).toEqual(["good", "bad"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([entry("bad")]);
});

it("1877-S2 a deletion the account refuses is tried once per call and not again by a trigger", async () => {
  const deletes: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if (init?.method === "DELETE") {
      const id = String(_url).split("id=").pop() ?? "";
      deletes.push(decodeURIComponent(id));
      return new Response("{}", { status: id === "bad" ? 500 : 200 });
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const device = memoryDeviceStore<RideUpload>();
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device,
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 0,
    timeoutMs: 10_000,
  });
  await settle();
  await sync.delete("bad");
  await sync.delete("ok");
  sync.trigger();
  await settle();
  expect(deletes).toEqual(["bad", "ok"]);
  expect(await device.outbox.load("rides.outbox")).toEqual([
    { id: "bad", failures: 0, lastTriedAt: 0 },
  ]);
});

const entry1949 = (id: string) => ({ id, failures: 0, lastTriedAt: 0 });

const recorder1949 = (putStatus: number) => {
  const puts: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      puts.push(JSON.parse(String(init?.body)).id);
      return putStatus === 200
        ? new Response(JSON.stringify({ ok: true, version: 1 }))
        : new Response("{}", { status: putStatus });
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  return { puts, fetcher };
};

const finish1949 = (file: ReturnType<RideFileStore["file"]>, name: string) => {
  let now = Date.parse("2026-12-05T08:00:00Z");
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const handlers1949 = () => {
  const handlers = new Map<string, Array<() => void>>();
  const on = (n: string, h: () => void) =>
    handlers.set(n, [...(handlers.get(n) ?? []), h]);
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: on,
  });
  vi.stubGlobal("window", { addEventListener: on });
  return (names: string[]) => {
    for (const n of names) for (const h of handlers.get(n) ?? []) h();
  };
};

const options1949 = (
  store: RideFileStore,
  device: ReturnType<typeof memoryDeviceStore<RideUpload>>,
  fetcher: typeof fetch,
) => ({
  store,
  device,
  load: async () => auth,
  fetcher,
  onApplied: () => {},
  enabled: () => true,
  signInWaitMs: () => 0,
  timeoutMs: 10_000,
});

it("1949-S1 a Ride whose upload failed is not sent again by the hook, the go or a trigger", async () => {
  const { puts, fetcher } = recorder1949(503);
  const device = memoryDeviceStore<RideUpload>();
  const sync = startRidesSync(
    options1949(memoryRideFileStore(), device, fetcher),
  );
  await settle();
  puts.length = 0;
  finish1949(sync.rides.file("new"), "new");
  await settle();
  sync.trigger(true);
  await settle();
  expect(puts).toEqual(["new"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([
    entry1949("new"),
  ]);
});

it("1949-S2 a Ride left waiting is sent once per open, not by focus, visibility or online", async () => {
  const { puts, fetcher } = recorder1949(503);
  const store = memoryRideFileStore();
  finish1949(store.file("waiting"), "waiting");
  const before = await store.read("waiting");
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", [entry1949("waiting")]);
  const fire = handlers1949();
  startRidesSync(options1949(store, device, fetcher));
  await settle();
  fire(["focus", "visibilitychange", "online"]);
  await settle();
  expect(puts).toEqual(["waiting"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([
    entry1949("waiting"),
  ]);
  expect(await store.read("waiting")).toEqual(before);
});

it("1949-S3 a Ride finished offline is not tried and is sent once when the connection returns", async () => {
  const { puts, fetcher } = recorder1949(200);
  const device = memoryDeviceStore<RideUpload>();
  const fire = handlers1949();
  vi.stubGlobal("navigator", { onLine: false });
  const sync = startRidesSync(
    options1949(memoryRideFileStore(), device, fetcher),
  );
  await settle();
  finish1949(sync.rides.file("off"), "off");
  await settle();
  expect(puts).toEqual([]);
  const queued = await device.outbox.load("rides.sendQueue");
  expect(queued.map((q) => q.id)).toEqual(["off"]);
  vi.stubGlobal("navigator", { onLine: true });
  fire(["online"]);
  await settle();
  expect(puts).toEqual(["off"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
});

it("1950-S2 Try again sends a waiting Ride once more and answers", async () => {
  let status = 503;
  const puts: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      puts.push(JSON.parse(String(init?.body)).id);
      return status === 200
        ? new Response(JSON.stringify({ ok: true, version: 1 }))
        : new Response("{}", { status });
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const store = memoryRideFileStore();
  finish1949(store.file("w"), "w");
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", [entry1949("w")]);
  startRidesSync(options1949(store, device, fetcher));
  await settle();
  expect(puts).toEqual(["w"]);
  expect(await retryWaitingRides?.()).toEqual({
    ok: false,
    reason: "The server had a problem (error 503).",
  });
  expect(puts).toEqual(["w", "w"]);
  status = 200;
  expect(await retryWaitingRides?.()).toEqual({ ok: true });
  expect(puts).toEqual(["w", "w", "w"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
});

it("2003-S2 a failing Ride is named with when it is sent next, and Try again says the same", async () => {
  const puts: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      puts.push(JSON.parse(String(init?.body)).id);
      return new Response("{}", { status: 503 });
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const store = memoryRideFileStore();
  finish1949(store.file("w"), "w");
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", [entry1949("w")]);
  startRidesSync(options1949(store, device, fetcher));
  await settle();
  const text =
    "The server had a problem (error 503). Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.";
  expect(puts).toEqual(["w"]);
  expect(getSyncStatuses().rides.error).toBe(text);
  expect(await retryWaitingRides?.()).toEqual({
    ok: false,
    reason: "The server had a problem (error 503).",
  });
  expect(puts).toEqual(["w", "w"]);
  expect(getSyncStatuses().rides.error).toBe(text);
});

const deleteRig1952 = (badStatus: () => number) => {
  const deletes: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if (init?.method === "DELETE") {
      const id = decodeURIComponent(String(_url).split("id=").pop() ?? "");
      deletes.push(id);
      return id === "bad"
        ? new Response("{}", { status: badStatus() })
        : new Response("{}");
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const device = memoryDeviceStore<RideUpload>();
  const start = () =>
    startRidesSync({
      store: memoryRideFileStore(),
      device,
      load: async () => auth,
      fetcher,
      onApplied: () => {},
      enabled: () => true,
      signInWaitMs: () => 0,
      timeoutMs: 10_000,
    });
  return { deletes, device, start };
};

it("1952-S1 a failed deletion is sent once and a trigger does not send it again", async () => {
  const rig = deleteRig1952(() => 500);
  const sync = rig.start();
  await settle();
  await sync.delete("bad");
  await sync.delete("ok");
  sync.trigger();
  await settle();
  expect(rig.deletes).toEqual(["bad", "ok"]);
  expect(await rig.device.outbox.load("rides.outbox")).toEqual([
    { id: "bad", failures: 0, lastTriedAt: 0 },
  ]);
});

it("1952-S2 a deletion left waiting is sent once per open, not by focus, visibility or online", async () => {
  const fire = handlers1949();
  const rig = deleteRig1952(() => 500);
  await rig.device.outbox.save("rides.outbox", [
    { id: "bad", failures: 0, lastTriedAt: 0 },
  ]);
  rig.start();
  await settle();
  for (const n of ["focus", "visibilitychange", "online"]) {
    fire([n]);
    await settle();
  }
  expect(rig.deletes).toEqual(["bad"]);
  expect(await rig.device.outbox.load("rides.outbox")).toEqual([
    { id: "bad", failures: 0, lastTriedAt: 0 },
  ]);
});

it("1952-S4 Try again sends a waiting deletion once more and clears it when it works", async () => {
  let status = 500;
  const rig = deleteRig1952(() => status);
  const sync = rig.start();
  await settle();
  await sync.delete("bad");
  expect(rig.deletes).toEqual(["bad"]);
  await retryWaitingRides();
  expect(rig.deletes).toEqual(["bad", "bad"]);
  expect(await rig.device.outbox.load("rides.outbox")).toEqual([
    { id: "bad", failures: 0, lastTriedAt: 0 },
  ]);
  status = 200;
  await retryWaitingRides();
  expect(rig.deletes).toEqual(["bad", "bad", "bad"]);
  expect(await rig.device.outbox.load("rides.outbox")).toEqual([]);
});

const CAL2053 = ["calendar", "2026-12-01", "2026-12-31"];
const WAIT2053 =
  "Some changes are waiting to be sent. They are sent when you open or refresh the app, or press Try again.";
const world2053 = async (opts: {
  sinceStatus?: number;
  deleteStatus?: number;
}) => {
  const empty: { rides: unknown[]; deleted: string[]; cursor: number } = {
    rides: [],
    deleted: [],
    cursor: 1,
  };
  const answer = { since: empty };
  const fetcher: typeof fetch = async (url, init) => {
    const u = String(url);
    if (init?.method === "DELETE")
      return new Response("{}", { status: opts.deleteStatus ?? 200 });
    if (u.includes("since="))
      return opts.sinceStatus
        ? new Response("{}", { status: opts.sinceStatus })
        : new Response(JSON.stringify(answer.since));
    if (u.includes("/api/fitness")) return new Response('{"days":[]}');
    return new Response('{"rides":[]}');
  };
  const answers = createAnswerClient(async () => "tok", fetcher);
  const sync = startRidesSync({
    ...options1949(
      memoryRideFileStore(),
      memoryDeviceStore<RideUpload>(),
      fetcher,
    ),
    answers,
  });
  return { answers, sync, answer, fetcher };
};
const setCal2053 = (answers: ReturnType<typeof createAnswerClient>) =>
  answers.setQueryData(CAL2053, { rides: [], plans: [] });
const other2053 = {
  id: "other1",
  startedAt: 1797750000000,
  durationSeconds: 3600,
  load: 50,
  source: "recorded",
  name: "Other device",
  version: 1,
};

it("2053-S1 a sync that finds a new Ride on the account invalidates the Calendar and tells listeners once", async () => {
  const { answers, sync, answer } = await world2053({});
  expect(await syncRidesNow()).toEqual({ ok: true });
  setCal2053(answers);
  let calls = 0;
  sync.subscribe(() => calls++);
  answer.since = { rides: [other2053], deleted: [], cursor: 2 };
  expect(await syncRidesNow()).toEqual({ ok: true });
  expect(answers.getQueryState(CAL2053)?.isInvalidated).toBe(true);
  expect(calls).toBe(1);
});

it("2053-S2 a sync that finds a deletion on the account invalidates the Calendar", async () => {
  const { answers, answer } = await world2053({});
  expect(await syncRidesNow()).toEqual({ ok: true });
  setCal2053(answers);
  answer.since = { rides: [], deleted: ["other1"], cursor: 2 };
  expect(await syncRidesNow()).toEqual({ ok: true });
  expect(answers.getQueryState(CAL2053)?.isInvalidated).toBe(true);
});

const READ2058 = "Rides from your other devices could not be read: ";
const world2058 = async (since: () => Response, deleteStatus = 200) => {
  const fetcher: typeof fetch = async (url, init) => {
    if (init?.method === "DELETE")
      return new Response("{}", { status: deleteStatus });
    if (String(url).includes("since=")) return since();
    return new Response('{"rides":[]}');
  };
  const sync = startRidesSync(
    options1949(
      memoryRideFileStore(),
      memoryDeviceStore<RideUpload>(),
      fetcher,
    ),
  );
  return { sync };
};
const feedCase2058 = async (since: () => Response, text: string) => {
  await world2058(since);
  expect(await syncRidesNow()).toEqual({ ok: false, reason: READ2058 + text });
  expect(getSyncStatuses().rides.phase).toBe("failed");
  expect(getSyncStatuses().rides.error).toBe(READ2058 + text);
};

it("2058-S1 a 500 on the changes feed says the Rides from other devices could not be read", () =>
  feedCase2058(
    () => new Response("{}", { status: 500 }),
    "The server had a problem (error 500).",
  ));

it("2058-S2 a 422 on the changes feed says the same with its code", () =>
  feedCase2058(
    () => new Response("{}", { status: 422 }),
    "The server had a problem (error 422).",
  ));

it("2058-S3 an unreadable changes answer says something went wrong", () =>
  feedCase2058(
    () => new Response("not json", { status: 200 }),
    "Something went wrong while syncing.",
  ));

it("2058-S4 a failing feed with a deletion waiting adds the waiting words", async () => {
  let fail = false;
  const { sync } = await world2058(
    () =>
      fail
        ? new Response("{}", { status: 500 })
        : new Response('{"rides":[],"deleted":[],"cursor":1}'),
    500,
  );
  expect(await syncRidesNow()).toEqual({ ok: true });
  await sync.delete("r1");
  fail = true;
  expect(await syncRidesNow()).toEqual({
    ok: false,
    reason: `${READ2058}The server had a problem (error 500).`,
  });
  expect(getSyncStatuses().rides.error).toBe(
    `${READ2058}The server had a problem (error 500). ${WAIT2053}`,
  );
});

it("2053-S4 a deletion the account refuses keeps the sync from saying Synced", async () => {
  const { sync } = await world2053({ deleteStatus: 500 });
  expect(await syncRidesNow()).toEqual({ ok: true });
  await sync.delete("r1");
  expect(await syncRidesNow()).toEqual({ ok: false, reason: WAIT2053 });
  expect(getSyncStatuses().rides.phase).toBe("failed");
});
