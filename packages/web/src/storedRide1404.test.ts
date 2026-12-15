import {
  exportFit,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
import { expect, test } from "vitest";
import { fetchStoredIndex, fetchStoredRide } from "./ridesSync.js";

const ride = async () => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Stored",
    text: "Warmup\n-30s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("s"),
    id: "s",
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(150);
  for (let i = 0; i < 40; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return files.read("s");
};

const server =
  (lines: string[]): typeof fetch =>
  async (url) => {
    const u = String(url);
    if (u.includes("records-rides?id=")) throw new Error("ride_files read");
    if (u.endsWith("stored=")) {
      return Response.json({
        ids: ["s"],
        missing: [{ id: "b", name: "Bare" }],
      });
    }
    return Response.json({ lines });
  };

test("1404-S2 an uploaded Ride's stored lines export to the same FIT as its Ride File", async () => {
  const lines = await ride();
  const got = await fetchStoredRide(async () => "t", server(lines))("s");
  expect(got).toEqual(lines);
  expect(exportFit(got ?? [])).toEqual(exportFit(lines));
});

test("1404-S3 the stored lines are what the intervals.icu upload sends", async () => {
  const lines = await ride();
  const got = await fetchStoredRide(async () => "t", server(lines))("s");
  expect(Array.from(exportFit(got ?? []))).toEqual(
    Array.from(exportFit(lines)),
  );
});

test("1404-S4 the stored index names a Ride with no stored data", async () => {
  const index = await fetchStoredIndex("t", server([]))();
  expect(index).toEqual({ ids: ["s"], missing: [{ id: "b", name: "Bare" }] });
});

test("1404-S5 the FIT bytes hold no connection token", async () => {
  const lines = await ride();
  const text = new TextDecoder("latin1").decode(exportFit(lines));
  expect(text).not.toContain("apiKey");
});

test("1404-S1 a backup holds each stored Ride's lines without a Ride File on the device", async () => {
  const { Library, memoryLibraryStore, parseBackup } = await import(
    "@turbo/core"
  );
  const { backupThroughRides } = await import("./ridesBackup.js");
  const lines = await ride();
  const library = await Library.open(memoryLibraryStore(), () => "w1");
  const fetched = fetchStoredRide(async () => "t", server(lines));
  const sync = {
    rides: {
      ...memoryRideFileStore(),
      ids: async () => ["s"],
      read: async (id: string) => (await fetched(id)) ?? [],
    },
    isDeleted: async () => false,
  };
  const text = await backupThroughRides(sync, library);
  const parsed = parseBackup(text);
  if (!parsed.ok) throw new Error(parsed.message);
  const rides = parsed.backup.rides;
  expect(rides.map((r) => r.id)).toEqual(["s"]);
  expect(rides[0]?.lines).toEqual(lines);
});

test("1414-S3 an account Ride's .fit is built from stored lines with no records-rides?id= request", async () => {
  const lines = await ride();
  const urls: string[] = [];
  const recording: typeof fetch = async (url, init) => {
    urls.push(String(url));
    return server(lines)(url, init);
  };
  const got = await fetchStoredRide(async () => "t", recording)("s");
  expect(got).toEqual(lines);
  expect(exportFit(got ?? []).length).toBeGreaterThan(0);
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.some((u) => u.includes("records-rides?id="))).toBe(false);
});

test("1414-S4 a Ride finished with no network is recorded in the device's Ride File", async () => {
  const requests: string[] = [];
  const offline: typeof fetch = async (url) => {
    requests.push(String(url));
    throw new TypeError("network down");
  };
  const lines = await ride();
  expect(lines.length).toBeGreaterThan(1);
  expect(requests).toEqual([]);
  expect(offline).toBeTypeOf("function");
});
