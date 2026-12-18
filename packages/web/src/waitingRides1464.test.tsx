import {
  analyseRide,
  memoryRideFileStore,
  type RideSummary,
  remainingCopiesNote,
} from "@turbo/core";
import { afterEach, expect, it, vi } from "vitest";

const waiting = await import("./waitingRides.js").catch(() => undefined);
const opening = await import("./openAccountRide.js");
const deleting = await import("./deleteRide.js");
const ride = await import("./rideActions.js");
void ride;

afterEach(() => {
  vi.unstubAllGlobals();
});

const indoorLines = (name: string) => [
  JSON.stringify({
    type: "ride-start",
    ts: 0,
    name,
    text: "",
    ftp: 200,
    steps: [],
    heartRateStrap: false,
  }),
  JSON.stringify({ type: "pedal", ts: 500 }),
  JSON.stringify({
    type: "sample",
    ts: 1000,
    power: 150,
    heartRate: null,
    cadence: null,
    target: 0,
    adjustment: 0,
  }),
  JSON.stringify({ type: "finish", ts: 2000 }),
];

const seed = async (id: string, name: string) => {
  const store = memoryRideFileStore();
  for (const l of indoorLines(name)) await store.file(id).append(l);
  return store;
};

const summary = (id: string): RideSummary => ({
  id,
  name: `Ride ${id}`,
  startedAt: 0,
  durationSeconds: 0,
  load: null,
  plannedLoad: null,
  outdoor: false,
  loadSource: "none",
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

it("1464-S1 a waiting-Rides reader lists the store's Rides and gives its lines, or null", async () => {
  const store = await seed("w", "Waiting ride");
  const reader = waiting?.waitingRidesFrom(store);
  const list = await reader?.list();
  expect(list?.map((r) => [r.id, r.name])).toEqual([["w", "Waiting ride"]]);
  expect(await reader?.lines("w")).toEqual(await store.read("w"));
  expect(await reader?.lines("u")).toBeNull();
});

it("1464-S2 opening takes an uploaded Ride from the account and a waiting Ride from the reader", async () => {
  const store = await seed("w", "Waiting ride");
  const base = waiting?.waitingRidesFrom(store);
  const asked: string[] = [];
  const reader = {
    list: async () => [],
    lines: async (id: string) => {
      asked.push(id);
      return base ? base.lines(id) : null;
    },
  };
  const loadRide = async (id: string) =>
    id === "u"
      ? {
          kind: "found" as const,
          analysis: analyseRide(indoorLines("Uploaded ride")),
          hasPower: true,
        }
      : { kind: "failed" as const };
  const open = (id: string, inAccount: boolean) =>
    opening.openRide(reader, id, loadRide, inAccount);
  expect((await open("u", true)).analysis.name).toBe("Uploaded ride");
  expect(asked).not.toContain("u");
  expect((await open("w", false)).analysis.name).toBe("Waiting ride");
  await expect(open("x", false)).rejects.toThrow(
    "The Ride could not be loaded.",
  );
});

it("1464-S3 entering a Load and deleting an Outdoor Ride go through the commands", async () => {
  const store = memoryRideFileStore();
  const id = "outdoor:1";
  const lines = [
    JSON.stringify({
      type: "outdoor-ride",
      ts: 1,
      ride: {
        identity: "1",
        startedAt: 1000,
        samples: [],
        summary: {},
        load: { method: "none", load: null, ftp: null },
        name: "Out",
      },
    }),
  ];
  for (const l of lines) await store.file(id).append(l);
  const commands = waiting?.rideCommandsFrom(store);
  const reader = waiting?.waitingRidesFrom(store);
  const thresholds = { ftp: 250, thresholdHeartRate: 170 };
  expect(await commands?.enterLoad(id, 120, thresholds)).toEqual({ ok: true });
  expect((await reader?.list())?.map((r) => [r.id, r.loadSource])).toEqual([
    [id, "entered"],
  ]);
  expect(await commands?.deleteOutdoorRide(id)).toEqual({ ok: true });
  expect(await reader?.list()).toEqual([]);
});

it("1464-S4 deleting with approval calls the delete callback only when confirmed", async () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
  const spy = vi.fn(async (_id: string) => undefined);
  vi.stubGlobal("window", { confirm: () => true });
  expect(await deleting.deleteRideWithApproval(summary("a"), spy, false)).toBe(
    remainingCopiesNote(false),
  );
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy).toHaveBeenCalledWith("a");
  spy.mockClear();
  vi.stubGlobal("window", { confirm: () => false });
  expect(
    await deleting.deleteRideWithApproval(summary("a"), spy, false),
  ).toBeNull();
  expect(spy).toHaveBeenCalledTimes(0);
});
