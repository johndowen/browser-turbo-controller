import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createRidesModule,
  importedServerId,
  memoryDeviceStore,
  memoryRideFileStore,
  type RecordsRideClient,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { expect, it } from "vitest";

const record = (files: ReturnType<typeof memoryRideFileStore>, id: string) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
};

const world = (
  feed: { deleted: string[]; cursor: number | null } | "fails" | "none",
) => {
  const files = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
  const asked: (number | null)[] = [];
  const uploads: string[] = [];
  const client: RecordsRideClient = {
    ...(feed === "none"
      ? {}
      : {
          changes: async (since: number | null) => {
            asked.push(since);
            if (feed === "fails") throw new Error("offline");
            return {
              rides: [],
              deleted: feed.deleted,
              cursor: feed.cursor ?? Number.NaN,
              full: false,
            };
          },
        }),
    list: async () => [],
    download: async () => null,
    upload: async (ride: RideUpload) => {
      uploads.push(ride.id);
      return 1;
    },
    remove: async () => {},
  };
  const rides = createRidesModule({ files, device, records: client });
  return { files, device, rides, asked, uploads };
};

it("1394-S1 a Ride deleted here is known as deleted offline and before any sync", async () => {
  const w = world("none");
  const id = "imp-1";
  record(w.files, id);
  await w.rides.finish(id);
  w.files.file(id).clear();
  await w.rides.delete(id);
  expect(await w.rides.isDeleted(id)).toBe(true);
  expect(await w.rides.isDeleted("other")).toBe(false);
});

it("1394-S2 a deletion listed on the feed in wire form blocks the local id", async () => {
  const w = world({ deleted: [importedServerId("outdoor-x")], cursor: 5 });
  expect(await w.rides.isDeleted("outdoor-x")).toBe(false);
  await w.rides.sync();
  expect(await w.rides.isDeleted("outdoor-x")).toBe(true);
  expect(await w.rides.isDeleted(importedServerId("outdoor-x"))).toBe(true);
});

it("1394-S4 the first sync reads the feed from 0 once, keeps tombstones and survives a failing feed", async () => {
  const w = world({ deleted: ["a", importedServerId("b")], cursor: 9 });
  record(w.files, "mine");
  await w.rides.finish("mine");
  await w.rides.sync();
  expect(w.asked).toEqual([0]);
  expect(await w.rides.isDeleted("a")).toBe(true);
  expect(await w.rides.isDeleted("b")).toBe(true);
  expect(await w.files.ids()).toEqual(["mine"]);
  expect(w.uploads).toEqual(["mine"]);
  await w.rides.sync();
  expect(w.asked).toEqual([0, 9]);

  const nullCursor = world({ deleted: [], cursor: null });
  await nullCursor.rides.sync();
  await nullCursor.rides.sync();
  expect(nullCursor.asked).toEqual([0, 0]);
  const failing = world("fails");
  record(failing.files, "mine");
  await failing.rides.finish("mine");
  await failing.rides.sync();
  expect(failing.uploads).toEqual(["mine"]);

  for (const f of ["deleteRide.ts", "ridesSync.ts", "OutdoorRidePanel.tsx"])
    expect(readFileSync(join(__dirname, f), "utf8")).not.toMatch(
      /deletedRides/,
    );
});

it("2246-S1 the unused backup and restore files are gone", async () => {
  const { existsSync } = await import("node:fs");
  const paths = [
    "../../core/src/backup.ts",
    "../../core/src/backup.test.ts",
    "ridesBackup.ts",
    "ridesBackup.test.ts",
  ];
  expect(paths.filter((p) => existsSync(join(__dirname, p)))).toEqual([]);
});

it("2246-S2 core no longer exports the backup names", async () => {
  const core = await import("@turbo/core");
  const names = [
    "BACKUP_VERSION",
    "backupChunks",
    "parseBackup",
    "restoreBackup",
    "serialiseBackup",
  ];
  expect(names.filter((n) => n in core)).toEqual([]);
});
