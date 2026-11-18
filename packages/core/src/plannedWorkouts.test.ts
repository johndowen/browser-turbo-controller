import { describe, expect, it } from "vitest";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  parseBackup,
  restoreBackup,
  serialiseBackup,
} from "./index.js";

const TEXT = "-60m 100%";
const TODAY = "2026-11-10";

async function open(store = memoryLibraryStore(), today = TODAY) {
  let n = 0;
  const library = await Library.open(
    store,
    () => `id-${++n}`,
    () => today,
  );
  await library.setFtp(200);
  return library;
}

describe("Planned Workouts", () => {
  it("stores a copy of the name and text with an estimated Load", async () => {
    const library = await open();
    const result = await library.planWorkout("2026-11-12", "Steady", TEXT);
    expect(result).toMatchObject({ ok: true });
    expect(library.plans).toEqual([
      { date: "2026-11-12", name: "Steady", text: TEXT, load: 100 },
    ]);
  });

  it("rejects an invalid Workout or date", async () => {
    const library = await open();
    expect((await library.planWorkout("2026-11-12", "X", "nonsense")).ok).toBe(
      false,
    );
    expect((await library.planWorkout("tomorrow", "X", TEXT)).ok).toBe(false);
    expect(library.plans).toEqual([]);
  });

  it("does not replace an occupied date unless confirmed", async () => {
    const library = await open();
    await library.planWorkout("2026-11-12", "A", TEXT);
    const refused = await library.planWorkout("2026-11-12", "B", TEXT);
    expect(refused).toMatchObject({ ok: false, occupied: true });
    expect(library.plans[0]?.name).toBe("A");
    const replaced = await library.planWorkout("2026-11-12", "B", TEXT, {
      replace: true,
    });
    expect(replaced.ok).toBe(true);
    expect(library.plans).toHaveLength(1);
    expect(library.plans[0]?.name).toBe("B");
  });

  it("plans a Starter Workout the same way", async () => {
    const library = await open();
    const result = await library.planStarterWorkout(
      "2026-11-12",
      "starter-zone-2-endurance",
    );
    expect(result.ok).toBe(true);
    expect(library.plans[0]?.name).toBeTruthy();
    expect((await library.planStarterWorkout("2026-11-13", "nope")).ok).toBe(
      false,
    );
  });

  it("moves and removes a plan", async () => {
    const library = await open();
    await library.planWorkout("2026-11-12", "A", TEXT);
    await library.planWorkout("2026-11-14", "B", TEXT);
    expect(await library.movePlan("2026-11-12", "2026-11-14")).toMatchObject({
      ok: false,
      occupied: true,
    });
    expect((await library.movePlan("2026-11-12", "2026-11-13")).ok).toBe(true);
    expect(library.plans.map((p) => p.date)).toEqual([
      "2026-11-13",
      "2026-11-14",
    ]);
    expect(
      (await library.movePlan("2026-11-13", "2026-11-14", { replace: true }))
        .ok,
    ).toBe(true);
    expect(library.plans).toHaveLength(1);
    await library.removePlan("2026-11-14");
    expect(library.plans).toEqual([]);
  });

  it("is not changed by editing or deleting the Library Workout", async () => {
    const library = await open();
    const created = await library.create("Steady", TEXT);
    if (!created.ok) throw new Error("create");
    await library.planWorkout(
      "2026-11-12",
      created.workout.name,
      created.workout.text,
    );
    await library.update(created.workout.id, "Renamed", "-10m 50%");
    await library.delete(created.workout.id);
    expect(library.plans[0]).toMatchObject({
      name: "Steady",
      text: TEXT,
      load: 100,
    });
  });

  it("re-estimates future plans when FTP changes, leaving past plans", async () => {
    const library = await open(memoryLibraryStore(), "2026-11-10");
    for (const [date, name] of [
      ["2026-11-12", "Future"],
      ["2026-11-10", "Today"],
      ["2026-11-05", "Past"],
    ] as const)
      await library.planWorkout(date, name, "-60m 200w");
    expect(library.plans.map((p) => p.load)).toEqual([100, 100, 100]);
    await library.setFtp(400);
    const after = Object.fromEntries(
      library.plans.map((p) => [p.name, p.load]),
    );
    expect(after).toEqual({ Future: 25, Today: 25, Past: 100 });
  });

  it("gives a plan no Load until FTP is entered, then only today and later", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(
      store,
      () => "id",
      () => TODAY,
    );
    for (const [date, name] of [
      ["2026-11-12", "Future"],
      ["2026-11-10", "Today"],
      ["2026-11-05", "Past"],
    ] as const)
      await library.planWorkout(date, name, "-60m 200w");
    expect(library.plans.map((p) => p.load)).toEqual([null, null, null]);
    await library.setFtp(200);
    const loads = Object.fromEntries(
      library.plans.map((p) => [p.name, p.load]),
    );
    expect(loads).toEqual({ Future: 100, Today: 100, Past: null });
    const reopened = await Library.open(
      store,
      () => "id",
      () => TODAY,
    );
    expect(reopened.plans.map((p) => p.load)).toEqual([null, 100, 100]);
  });

  it("re-estimates plans when FTP is saved with the whole Rider section", async () => {
    const library = await open();
    await library.planWorkout("2026-11-12", "Future", "-60m 200w");
    await library.planWorkout("2026-11-01", "Past", "-60m 200w");
    await library.setRider({ ftp: "400" }, TODAY);
    expect(library.plans.map((p) => [p.name, p.load])).toEqual([
      ["Past", 100],
      ["Future", 25],
    ]);
  });

  it("persists plans through the store", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.planWorkout("2026-11-12", "A", TEXT);
    expect((await open(store)).plans).toHaveLength(1);
  });
});

describe("Planned Workouts in backup", () => {
  const input = (library: Library) => ({
    profile: library.profileData,
    workouts: library.workouts,
    plans: library.plans,
    rideIds: [],
    readRide: async () => [],
  });

  it("survive backup and restore", async () => {
    const library = await open();
    await library.planWorkout("2026-11-12", "A", TEXT);
    const parsed = parseBackup(await serialiseBackup(input(library)));
    if (!parsed.ok) throw new Error(parsed.message);
    const other = await open();
    await restoreBackup(parsed.backup, {
      library: other,
      rides: memoryRideFileStore(),
    });
    expect(other.plans).toEqual(library.plans);
  });

  it("restores an old backup without plans, clearing existing plans", async () => {
    const library = await open();
    await library.planWorkout("2026-11-12", "A", TEXT);
    const { plans: _p, ...old } = input(library);
    const parsed = parseBackup(await serialiseBackup(old));
    if (!parsed.ok) throw new Error(parsed.message);
    await restoreBackup(parsed.backup, {
      library,
      rides: memoryRideFileStore(),
    });
    expect(library.plans).toEqual([]);
  });

  it("refuses a damaged plan", () => {
    const text = JSON.stringify({
      version: 1,
      profile: { ftp: null },
      workouts: [],
      plans: [{ date: 1 }],
      rides: [],
    });
    expect(parseBackup(text).ok).toBe(false);
  });
});
