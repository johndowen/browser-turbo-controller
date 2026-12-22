import "fake-indexeddb/auto";
import {
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAnswerClient } from "./accountAnswers.js";
import { ridesFromDayNext } from "./accountFitness.js";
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
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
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

const record = (
  file: ReturnType<ReturnType<typeof memoryRideFileStore>["file"]>,
  name: string,
  start: string,
) => {
  let now = Date.parse(start);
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

const days = Array.from({ length: 20 }, (_, i) => ({
  date: `2026-12-${String(i + 1).padStart(2, "0")}`,
  load: 0,
  fitness: 40,
  fatigue: 30,
  form: 10,
}));

const open = async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = String(url);
    calls.push(`${init?.method ?? "GET"} ${u}`);
    if (u.startsWith("/api/fitness"))
      return new Response(JSON.stringify({ days: [] }));
    if (u.startsWith("/api/records-rides"))
      return new Response("no", { status: 503 });
    return new Response("{}");
  };
  const client = createAnswerClient(async () => "tok", fetcher);
  const store = memoryRideFileStore();
  record(store.file("old"), "old", "2026-12-05T08:00:00Z");
  const sync = startRidesSync({
    store,
    device: await indexedDbDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    answers: client,
  });
  await settle();
  client.setQueryData(["fitness"], days);
  record(sync.rides.file("new"), "new", "2026-12-10T08:00:00Z");
  await settle();
  calls.length = 0;
  await sync.delete("old");
  await settle();
  return { calls, client };
};

describe("1671 taking a Ride off this device asks from that Ride's day", () => {
  it("1671-S1 the next Fitness ask starts the day before the deleted Ride's day", async () => {
    const { calls } = await open();
    expect(calls.find((c) => c.startsWith("GET /api/fitness"))).toBe(
      "GET /api/fitness?since=2026-12-04",
    );
  });

  it("1671-S2 the next Rides ask starts at the deleted Ride's day", async () => {
    const { client } = await open();
    expect(ridesFromDayNext.get(client)).toBe("2026-12-05");
  });
});
