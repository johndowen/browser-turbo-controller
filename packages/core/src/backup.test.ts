import { describe, expect, it } from "vitest";
import { BACKUP_VERSION, Library, backupChunks, memoryLibraryStore, memoryRideFileStore, serialiseBackup } from "./index.js";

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
  serialiseBackup({ profile: library.profileData, workouts: library.workouts, rideIds: await rides.ids(), readRide: (id) => rides.read(id) });

describe("backup", () => {
  it("holds the Profile, all Workouts and all Ride Files, and nothing else", async () => {
    const parsed = JSON.parse(await backup(await setup()));
    expect(Object.keys(parsed).sort()).toEqual(["profile", "rides", "version", "workouts"]);
    expect(parsed.profile).toEqual({ ftp: 250, riderWeight: 70 });
    expect(parsed.workouts).toEqual([{ id: "w1", name: "Threshold", text: "-10m 95%" }]);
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
    expect(JSON.parse(await backup(await setup())).version).toBe(BACKUP_VERSION);
  });

  it("with no Rides is still a valid file", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "x");
    const parsed = JSON.parse(await serialiseBackup({ profile: library.profileData, workouts: [], rideIds: [], readRide: async () => [] }));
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
    })) chunks.push(chunk);
    expect(maxReading).toBe(1);
    expect(chunks.length).toBe(ids.length + 2);
    expect(JSON.parse(chunks.join("")).rides).toHaveLength(300);
  });
});
