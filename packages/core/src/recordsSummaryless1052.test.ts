import { expect, it } from "vitest";
import {
  type RecordsRideClient,
  type RideRecordInfo,
  recordsRideAdapter,
} from "./recordsRideAdapter.js";
import type { RideSummaryData } from "./rideSync.js";

const base = {
  startedAt: 1,
  durationSeconds: 60,
  load: 50,
  source: "recorded",
};
const summary: RideSummaryData = {
  name: "Ride",
  startedAt: 1,
  durationSeconds: 60,
  load: 50,
  plannedLoad: null,
  outdoor: false,
  loadSource: "power",
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
const account = (withSummary: boolean) => {
  const downloads: string[] = [];
  const rides: RideRecordInfo[] = Array.from({ length: 58 }, (_, i) => ({
    ...base,
    id: `r${i}`,
    name: `Ride ${i}`,
    version: 1,
    ...(withSummary || i >= 45 ? { summary } : {}),
  }));
  const client: RecordsRideClient = {
    list: async () => rides,
    download: async (id) => {
      downloads.push(id);
      return ['{"t":1}'];
    },
    upload: async () => 1,
    remove: async () => {},
  };
  return { client, downloads, rides };
};

it("1052-S1 a sync lists all 58 Rides and downloads no Ride file", async () => {
  const { client, downloads } = account(false);
  const got = await recordsRideAdapter(client).pull("rides");
  expect(got).toHaveLength(58);
  expect(downloads).toEqual([]);
  expect(got[0]).toMatchObject({ name: "Ride 0", startedAt: 1, load: 50 });
  expect(got[0]?.durationSeconds).toBe(60);
});

it("1052-S2 a Ride without a summary has none, and a later sync brings it", async () => {
  const { client, rides, downloads } = account(false);
  const adapter = recordsRideAdapter(client);
  const first = (await adapter.pull("rides"))[0];
  expect(first?.summary).toBeUndefined();
  expect(first?.lines).toEqual([]);
  expect(downloads).toEqual([]);
  rides[0] = { ...base, id: "r0", name: "Ride 0", version: 2, summary };
  expect((await adapter.pull("rides"))[0]?.summary).toEqual(summary);
});

it("1052-S3 opening a Ride without a summary downloads its file alone", async () => {
  const { client, downloads } = account(false);
  const adapter = recordsRideAdapter(client);
  await adapter.pull("rides");
  expect(downloads).toEqual([]);
  expect(await client.download?.("r3")).toEqual(['{"t":1}']);
  expect(downloads).toEqual(["r3"]);
});
