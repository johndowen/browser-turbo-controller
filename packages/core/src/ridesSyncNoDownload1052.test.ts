import { expect, it } from "vitest";
import {
  type RecordsRideClient,
  recordsRideAdapter,
} from "./recordsRideAdapter.js";
import type { RideSummaryData } from "./rideSync.js";

const summary: RideSummaryData = {
  name: "n",
  startedAt: 1,
  durationSeconds: 60,
  load: 5,
  plannedLoad: null,
  outdoor: false,
  loadSource: "power",
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
const account = (withSummary: { current: boolean }) => {
  const downloads: string[] = [];
  const client: RecordsRideClient = {
    list: async () =>
      Array.from({ length: 58 }, (_, i) => ({
        id: `r${i}`,
        startedAt: 1000 + i,
        durationSeconds: 60,
        load: 7,
        source: "recorded",
        name: `Ride ${i}`,
        version: withSummary.current ? 2 : 1,
        ...(i < 13 || withSummary.current ? { summary } : {}),
      })),
    download: async (id) => {
      downloads.push(id);
      return ['{"t":1}'];
    },
    upload: async () => 1,
    remove: async () => {},
  };
  return { client, downloads };
};

it("1052-S1 a sync lists all 58 Rides and downloads no Ride file", async () => {
  const { client, downloads } = account({ current: false });
  const rides = await recordsRideAdapter(client).pull("rides");
  expect(downloads).toEqual([]);
  expect(rides).toHaveLength(58);
  expect(rides[40]).toMatchObject({
    name: "Ride 40",
    startedAt: 1040,
    load: 7,
  });
});

it("1052-S2 a Ride without a summary has none, and a later sync brings it", async () => {
  const flag = { current: false };
  const { client } = account(flag);
  const adapter = recordsRideAdapter(client);
  const first = await adapter.pull("rides");
  expect(first[40]?.summary).toBeUndefined();
  expect(first[40]?.lines).toEqual([]);
  flag.current = true;
  const again = await adapter.pull("rides");
  expect(again[40]?.summary).toMatchObject({ averagePower: 150 });
});

it("1052-S3 opening is left to the Ride file download, not the sync", async () => {
  const { client, downloads } = account({ current: false });
  await recordsRideAdapter(client).pull("rides");
  expect(downloads).toHaveLength(0);
  expect(await client.download("r40")).toEqual(['{"t":1}']);
  expect(downloads).toEqual(["r40"]);
});
