import { describe, expect, it } from "vitest";
import {
  BACKUP_VERSION,
  backupChunks,
  deleteAllData,
  Library,
  markRideDeleted,
  memoryDeletedRides,
  memoryLibraryStore,
  memoryRideFileStore,
  parseBackup,
  restoreBackup,
  serialiseBackup,
} from "./index.js";

const API_KEY = "secret-api-key-123";

async function setup() {
  let n = 0;
  const library = await Library.open(memoryLibraryStore(), () => `w${++n}`);
  await library.setRider({ ftp: "250", weight: "70" }, "2026-11-07");
  await library.setIntervalsCredentials("i42", API_KEY);
  await library.create("Threshold", "-10m 95%");
  const rides = memoryRideFileStore();
  rides.file("r1").append('{"type":"start"}');
  rides.file("r1").append('{"type":"sample"}');
  rides.file("r2").append('{"type":"start"}');
  return { library, rides };
}

const backup = async ({ library, rides }: Awaited<ReturnType<typeof setup>>) =>
  serialiseBackup({
    profile: library.profileData,
    workouts: library.workouts,
    rideIds: await rides.ids(),
    readRide: (id) => rides.read(id),
  });

describe("backup", () => {
  it("holds no Known devices", async () => {
    const text = await backup(await setup());
    expect(text).not.toContain("known");
    expect(text).not.toContain("lastUsed");
  });

  it("holds the Profile, Workouts, Planned Workouts and Ride Files, and nothing else", async () => {
    const parsed = JSON.parse(await backup(await setup()));
    expect(Object.keys(parsed).sort()).toEqual([
      "plans",
      "profile",
      "rides",
      "version",
      "workouts",
    ]);
    expect(parsed.profile).toEqual({ ftp: 250, riderWeight: 70 });
    expect(parsed.workouts).toEqual([
      { id: "w1", name: "Threshold", text: "-10m 95%" },
    ]);
    expect(parsed.rides).toEqual([
      { id: "r1", lines: ['{"type":"start"}', '{"type":"sample"}'] },
      { id: "r2", lines: ['{"type":"start"}'] },
    ]);
  });

  it("never contains the intervals.icu key, the athlete ID or the credentials field", async () => {
    const text = await backup(await setup());
    expect(text).not.toContain(API_KEY);
    expect(text).not.toContain("i42");
    expect(text).not.toContain("apiKey");
  });

  it("records a version", async () => {
    expect(JSON.parse(await backup(await setup())).version).toBe(
      BACKUP_VERSION,
    );
  });

  it("with no Rides is still a valid file", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "x");
    const parsed = JSON.parse(
      await serialiseBackup({
        profile: library.profileData,
        workouts: [],
        rideIds: [],
        readRide: async () => [],
      }),
    );
    expect(parsed.rides).toEqual([]);
  });

  it("with many Rides reads one Ride File at a time and yields a chunk per Ride", async () => {
    const ids = Array.from({ length: 300 }, (_, i) => `r${i}`);
    let reading = 0;
    let maxReading = 0;
    const chunks: string[] = [];
    for await (const chunk of backupChunks({
      profile: { ftp: null },
      workouts: [],
      rideIds: ids,
      readRide: async () => {
        maxReading = Math.max(maxReading, ++reading);
        await Promise.resolve();
        reading--;
        return ["line"];
      },
    }))
      chunks.push(chunk);
    expect(maxReading).toBe(1);
    expect(chunks.length).toBe(ids.length + 2);
    expect(JSON.parse(chunks.join("")).rides).toHaveLength(300);
  });
});

describe("restore", () => {
  const parse = (text: string) => {
    const r = parseBackup(text);
    if (!r.ok) throw new Error(r.message);
    return r.backup;
  };

  it("a backup restore does not bring a deleted Ride back", async () => {
    const text = await backup(await setup());
    const library = await Library.open(memoryLibraryStore(), () => "x");
    const rides = memoryRideFileStore();
    const deleted = memoryDeletedRides();
    markRideDeleted(deleted, "r1");
    await restoreBackup(parse(text), { library, rides, deleted });
    expect(await rides.ids()).toEqual(["r2"]);
  });

  it("a backup then restore round trip loses nothing", async () => {
    const source = await setup();
    const text = await backup(source);
    let n = 0;
    const library = await Library.open(memoryLibraryStore(), () => `x${++n}`);
    const rides = memoryRideFileStore();
    rides.file("old").append("old line");
    await restoreBackup(parse(text), { library, rides });
    expect(library.workouts).toEqual(source.library.workouts);
    expect(library.ftp).toBe(250);
    expect(library.riderWeight).toBe(70);
    expect(library.needsSetup).toBe(false);
    expect(library.intervalsCredentials).toBeNull();
    expect(await rides.ids()).toEqual(["r1", "r2"]);
    expect(await rides.read("r1")).toEqual([
      '{"type":"start"}',
      '{"type":"sample"}',
    ]);
    expect(await backup({ library, rides })).toBe(text);
  });

  it("restore reaches the store, so a reopened Library sees it", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(store, () => "n");
    await restoreBackup(parse(await backup(await setup())), {
      library,
      rides: memoryRideFileStore(),
    });
    const reopened = await Library.open(store, () => "n");
    expect(reopened.workouts.map((w) => w.name)).toEqual(["Threshold"]);
    expect(reopened.ftp).toBe(250);
  });

  const good = async () => await backup(await setup());
  const bad: [string, () => Promise<string>][] = [
    ["empty", async () => "  "],
    ["damaged", async () => (await good()).slice(0, 40)],
    ["not a backup", async () => "[1,2]"],
    [
      "unknown version",
      async () => JSON.stringify({ ...JSON.parse(await good()), version: "x" }),
    ],
    [
      "newer version",
      async () =>
        JSON.stringify({
          ...JSON.parse(await good()),
          version: BACKUP_VERSION + 1,
        }),
    ],
    [
      "damaged Workout",
      async () =>
        JSON.stringify({ ...JSON.parse(await good()), workouts: [{ id: 1 }] }),
    ],
    [
      "damaged Ride File",
      async () =>
        JSON.stringify({
          ...JSON.parse(await good()),
          rides: [{ id: "r", lines: [3] }],
        }),
    ],
    [
      "missing Profile",
      async () => JSON.stringify({ version: 1, workouts: [], rides: [] }),
    ],
    [
      "damaged starting form",
      async () =>
        JSON.stringify({
          version: 1,
          profile: { ftp: 250, startingForm: { fitness: 1 } },
          workouts: [],
          rides: [],
        }),
    ],
    [
      "Planned Workouts that are not a list",
      async () =>
        JSON.stringify({
          version: 1,
          profile: { ftp: null },
          workouts: [],
          plans: "nope",
          rides: [],
        }),
    ],
  ];
  it.each(bad)("a %s file is rejected with a message", async (_name, make) => {
    const result = parseBackup(await make());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/Nothing was changed/);
  });

  it("existing data is untouched after a rejected file", async () => {
    const existing = await setup();
    const before = await backup(existing);
    for (const [, make] of bad) {
      const result = parseBackup(await make());
      if (result.ok)
        await restoreBackup(result.backup, {
          library: existing.library,
          rides: existing.rides,
        });
    }
    expect(await backup(existing)).toBe(before);
  });
});

describe("delete all data", () => {
  it("clears the Known device memory", async () => {
    const { library, rides } = await setup();
    const stored = [{ id: "kickr", name: "KICKR", lastUsed: 1 }];
    await deleteAllData({
      library,
      rides,
      devices: { clear: () => stored.splice(0) },
    });
    expect(stored).toEqual([]);
  });

  it("removes the Profile, Workouts and Ride Files", async () => {
    const { library, rides } = await setup();
    await deleteAllData({ library, rides, devices: { clear() {} } });
    expect(library.workouts).toEqual([]);
    expect(library.ftp).toBeNull();
    expect(library.intervalsCredentials).toBeNull();
    expect(library.needsSetup).toBe(true);
    expect(await rides.ids()).toEqual([]);
  });
});
