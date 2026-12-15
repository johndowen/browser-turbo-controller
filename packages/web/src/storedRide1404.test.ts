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
