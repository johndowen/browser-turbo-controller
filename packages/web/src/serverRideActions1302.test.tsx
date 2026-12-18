import {
  exportFit,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitingRidesFrom } from "./waitingRides.js";

const h = vi.hoisted(() => {
  const emptyList = <T,>(): T[] => [];
  return {
    state: [] as unknown[],
    cursor: 0,
    downloads: emptyList<{ name: string; bytes: unknown; type: string }>(),
    posts: emptyList<{ filename: string; body: unknown }>(),
  };
});
vi.mock("react", () => ({
  useState: (init: unknown) => {
    const i = h.cursor++;
    if (!(i in h.state)) h.state[i] = init;
    return [
      h.state[i],
      (v: unknown) => {
        h.state[i] = typeof v === "function" ? v(h.state[i]) : v;
      },
    ];
  },
}));
vi.mock("./storage.js", () => ({
  downloadFile: (name: string, bytes: unknown, type: string) =>
    h.downloads.push({ name, bytes, type }),
  postToIntervals: async (a: { filename: string; body: unknown }) => {
    h.posts.push(a);
    return { status: 200 };
  },
  shownError: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}));

const { fitName, useRideActions } = await import("./rideActions.js");

const ride = (id: string): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id,
  name: "Ride",
  startedAt: Date.UTC(2026, 11, 7, 18),
  durationSeconds: 900,
  load: 20,
  plannedLoad: null,
  averagePower: 100,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const R = ride("R");
const D = ride("D");
const mk = (id: string) => [
  JSON.stringify({
    type: "ride-start",
    ts: 0,
    name: "Ride",
    text: "",
    ftp: 200,
    steps: [],
    heartRateStrap: false,
  }),
  JSON.stringify({ type: "pedal", ts: 500 }),
  JSON.stringify({
    type: "sample",
    ts: 1000,
    power: id === "R" ? 150 : 120,
    heartRate: null,
    cadence: null,
    target: 0,
    adjustment: 0,
  }),
  JSON.stringify({ type: "finish", ts: 2000 }),
];
const FAIL = "This Ride could not be fetched. Try again when you are online.";

type Fetcher = (id: string) => Promise<string[] | null>;
const world = async (fetchRide?: Fetcher) => {
  const files = memoryRideFileStore();
  for (const l of mk("D")) await files.file("D").append(l);
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setIntervalsCredentials("i1", "key");
  const errors: string[] = [];
  const get = () => {
    h.cursor = 0;
    return useRideActions(
      waitingRidesFrom(files),
      library,
      (m) => errors.push(m),
      fetchRide,
    )(R, () => undefined);
  };
  const press = async (key: string, r = R) => {
    h.cursor = 0;
    const acts = useRideActions(
      waitingRidesFrom(files),
      library,
      (m) => errors.push(m),
      fetchRide,
    )(r, () => undefined).actions;
    const a = acts.find((x) => x.key === key);
    if (a?.kind === "button") a.run();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await new Promise((r2) => setImmediate(r2));
  };
  return { files, library, errors, get, press };
};

beforeEach(() => {
  h.state = [];
  h.downloads = [];
  h.posts = [];
});

describe("1302", () => {
  it("1302-S1 upload works on a Ride held only in the account", async () => {
    const w = await world(async () => mk("R"));
    await w.press("upload");
    expect(h.posts).toHaveLength(1);
    expect(h.posts[0]?.body).toEqual(exportFit(mk("R")));
    expect(h.posts[0]?.filename).toBe(fitName(R));
    expect(w.get().message).toEqual({
      text: "Uploaded to intervals.icu.",
      failed: false,
    });
    expect(w.library.isUploaded("R")).toBe(true);
  });

  it("1302-S2 download works on a Ride held only in the account", async () => {
    const w = await world(async () => mk("R"));
    await w.press("download");
    expect(h.downloads).toEqual([
      {
        name: fitName(R),
        bytes: exportFit(mk("R")),
        type: "application/octet-stream",
      },
    ]);
    expect(w.errors).toEqual([]);
  });

  it.each<[string, Fetcher | undefined]>([
    ["404", async () => null],
    ["no lines", async () => null],
    ["no token", undefined],
    ["offline", async () => Promise.reject(new Error("offline"))],
  ])(
    "1302-S3 upload fails clearly when the fetch fails (%s)",
    async (_n, f) => {
      const w = await world(f);
      await w.press("upload");
      expect(h.posts).toEqual([]);
      expect(w.library.isUploaded("R")).toBe(false);
      expect(w.get().message).toEqual({ text: FAIL, failed: true });
      expect(w.get().actions.find((a) => a.key === "upload")?.label).toBe(
        "Retry Upload",
      );
    },
  );

  it.each<[string, Fetcher | undefined]>([
    ["offline", async () => Promise.reject(new Error("offline"))],
    ["404", async () => null],
  ])(
    "1302-S4 download shows the alert when the fetch fails (%s)",
    async (_n, f) => {
      const w = await world(f);
      await w.press("download");
      expect(h.downloads).toEqual([]);
      expect(w.errors).toEqual([FAIL]);
    },
  );

  it("1302-S5 the fetched Ride File is not stored on the device", async () => {
    const w = await world(async () => mk("R"));
    await w.press("upload");
    await w.press("download");
    expect(h.posts).toHaveLength(1);
    expect(h.downloads).toHaveLength(1);
    expect(await w.files.ids()).not.toContain("R");
    expect(await w.files.read("R")).toEqual([]);
    expect(await w.files.read("D")).toEqual(mk("D"));
  });

  it("1302-S6 a device Ride makes no server request", async () => {
    const asked: string[] = [];
    const w = await world(async (id) => {
      asked.push(id);
      return mk(id);
    });
    await w.press("download", D);
    await w.press("download", R);
    expect(asked).toEqual(["R"]);
    expect(h.downloads[0]?.bytes).toEqual(exportFit(mk("D")));
  });
});
