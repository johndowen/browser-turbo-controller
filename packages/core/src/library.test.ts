import { describe, expect, it } from "vitest";
import { Library, type LibraryStore, memoryLibraryStore } from "./index.js";

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

const open = (store: LibraryStore = memoryLibraryStore()) =>
  Library.open(store, counter());

const created = async (library: Library, name: string, text: string) => {
  const result = await library.create(name, text);
  if (!result.ok)
    throw new Error(
      `expected a saved Workout: ${JSON.stringify(result.errors)}`,
    );
  return result.workout;
};

describe("Workout Library", () => {
  it("starts empty", async () => {
    expect((await open()).workouts).toEqual([]);
  });

  it("creates a named Workout", async () => {
    const library = await open();
    const saved = await created(library, "Threshold", "-10m 95%");
    expect(saved).toMatchObject({ name: "Threshold", text: "-10m 95%" });
    expect(library.workouts).toEqual([saved]);
  });

  it("lists Workouts by name", async () => {
    const library = await open();
    await created(library, "sweet spot", "-10m 90%");
    await created(library, "Anaerobic", "-30s 150%");
    await created(library, "Base", "-1h 65%");
    expect(library.workouts.map((w) => w.name)).toEqual([
      "Anaerobic",
      "Base",
      "sweet spot",
    ]);
  });

  it("a reload does not bring back Workouts: the device store is no longer read", async () => {
    const store = memoryLibraryStore();
    const first = await open(store);
    await created(first, "Threshold", "-10m 95%");
    const reloaded = await Library.open(store, counter());
    expect(reloaded.workouts).toEqual([]);
  });

  it("refuses to save an invalid Workout, with line-numbered errors", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    const result = await library.create("Broken", "-10m 95%\n-10 fast");
    expect(result).toEqual({
      ok: false,
      errors: [{ line: 2, message: expect.any(String) }],
    });
    expect(library.workouts).toEqual([]);
    expect((await Library.open(store, counter())).workouts).toEqual([]);
  });

  it("refuses a Workout without a name", async () => {
    const library = await open();
    const result = await library.create("   ", "-10m 95%");
    expect(result.ok).toBe(false);
    expect(library.workouts).toEqual([]);
  });

  it("trims the name", async () => {
    const library = await open();
    expect((await created(library, "  Threshold ", "-10m 95%")).name).toBe(
      "Threshold",
    );
  });

  it("edits a Workout's name and text in place", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    const saved = await created(library, "Threshold", "-10m 95%");
    const result = await library.update(
      saved.id,
      "Over-unders",
      "-2m 95%\n-1m 105%",
    );
    expect(result.ok).toBe(true);
    const expected = [
      { id: saved.id, name: "Over-unders", text: "-2m 95%\n-1m 105%" },
    ];
    expect(library.workouts).toEqual(expected);
    expect(await store.listWorkouts()).toEqual([]);
  });

  it("refuses an invalid edit and keeps the saved Workout", async () => {
    const library = await open();
    const saved = await created(library, "Threshold", "-10m 95%");
    expect((await library.update(saved.id, "Threshold", "nonsense")).ok).toBe(
      false,
    );
    expect(library.workouts).toEqual([saved]);
  });

  it("refuses to edit a Workout that is not in the Library", async () => {
    const library = await open();
    const result = await library.update("missing", "Threshold", "-10m 95%");
    expect(result.ok).toBe(false);
  });

  it("duplicates a Workout under a new id and a copy name", async () => {
    const library = await open();
    const saved = await created(library, "Threshold", "-10m 95%");
    const copy = await library.duplicate(saved.id);
    expect(copy).toEqual({
      id: "id-2",
      name: "Threshold (copy)",
      text: "-10m 95%",
    });
    expect(library.workouts).toHaveLength(2);
  });

  it("deletes a Workout from the Library", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    const keep = await created(library, "Keep", "-10m 95%");
    const drop = await created(library, "Drop", "-10m 95%");
    await library.delete(drop.id);
    expect(library.workouts).toEqual([keep]);
  });
});

describe("Workout text export and import", () => {
  it("exports a Workout as a plain text file named after it", async () => {
    const library = await open();
    const saved = await created(
      library,
      "Threshold",
      "Warmup\n-10m ramp 30-80%",
    );
    expect(Library.exportWorkout(saved)).toEqual({
      filename: "Threshold.txt",
      text: "Warmup\n-10m ramp 30-80%",
    });
  });

  it("an exported file imports back to an identical Workout", async () => {
    const library = await open();
    const saved = await created(
      library,
      "VO2 5x3",
      "Warmup\n-10m ramp 30-80%\n\nSets 5x\n-3m 115%\n-3m 50%\n",
    );
    const file = Library.exportWorkout(saved);
    const result = await library.importWorkout(file.filename, file.text);
    if (!result.ok) throw new Error("expected the import to succeed");
    expect({ name: result.workout.name, text: result.workout.text }).toEqual({
      name: saved.name,
      text: saved.text,
    });
    expect(result.workout.id).not.toBe(saved.id);
  });

  it("replaces characters a file name cannot hold", () => {
    const file = Library.exportWorkout({
      id: "x",
      name: "Over/unders: 3x",
      text: "-1m 100%",
    });
    expect(file.filename).toBe("Over-unders- 3x.txt");
  });

  it("imports a file without a .txt extension using the whole file name", async () => {
    const library = await open();
    const result = await library.importWorkout("tempo", "-20m 85%");
    expect(result.ok && result.workout.name).toBe("tempo");
  });

  it("refuses to import an invalid Workout", async () => {
    const library = await open();
    const result = await library.importWorkout("Broken.txt", "-10 fast");
    expect(result.ok).toBe(false);
    expect(library.workouts).toEqual([]);
  });
});

describe("Rider profile", () => {
  it("has no FTP on first use", async () => {
    expect((await open()).ftp).toBeNull();
  });

  it("keeps the FTP in this Library only; a reload has none", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    expect(await library.setFtp(250)).toEqual({ ok: true });
    expect(library.ftp).toBe(250);
    expect((await Library.open(store, counter())).ftp).toBeNull();
  });

  it("the FTP stays editable", async () => {
    const library = await open();
    await library.setFtp(250);
    await library.setFtp(262);
    expect(library.ftp).toBe(262);
  });

  it.each([0, -5, 2.5, Number.NaN, 5000])(
    "refuses an FTP of %s",
    async (ftp) => {
      const library = await open();
      await library.setFtp(250);
      const result = await library.setFtp(ftp);
      expect(result.ok).toBe(false);
      expect(library.ftp).toBe(250);
    },
  );
});

describe("Rider section: Threshold Heart Rate and starting Fitness and Fatigue", () => {
  const TODAY = "2026-11-07";
  const full = {
    ftp: "250",
    weight: "70",
    thresholdHeartRate: "172",
    startingFitness: "48",
    startingFatigue: "55",
    startingAsOf: "2026-11-01",
  };

  it("keeps the new fields in this Library only; a reload has none", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    expect(await library.setRider(full, TODAY)).toEqual({ ok: true });
    expect(library.thresholdHeartRate).toBe(172);
    const reloaded = await Library.open(store, counter());
    expect(reloaded.ftp).toBeNull();
    expect(reloaded.riderWeight).toBe(75);
    expect(reloaded.thresholdHeartRate).toBeNull();
    expect(reloaded.startingForm).toBeNull();
  });

  it("opens a Profile saved before these fields existed and ignores its FTP", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ftp: 230, riderWeight: 68 });
    const library = await Library.open(store, counter());
    expect(library.ftp).toBeNull();
    expect(library.thresholdHeartRate).toBeNull();
    expect(library.startingForm).toBeNull();
  });

  it("changes nothing when any value is out of range", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.setRider(full, TODAY);
    const result = await library.setRider(
      { ...full, ftp: "300", thresholdHeartRate: "240" },
      TODAY,
    );
    expect(result.ok).toBe(false);
    expect(library.ftp).toBe(250);
    expect(library.thresholdHeartRate).toBe(172);
  });

  it("clears blank optional fields and keeps other Profile data", async () => {
    const library = await open();
    await library.setIntervalsCredentials("i1", "key");
    await library.setRider(full, TODAY);
    await library.setRider({ ftp: "250" }, TODAY);
    expect(library.thresholdHeartRate).toBeNull();
    expect(library.startingForm).toBeNull();
    expect(library.intervalsCredentials).toEqual({
      athleteId: "i1",
      apiKey: "key",
    });
  });

  it.each([49, 601])("single FTP save refuses %s", async (ftp) => {
    expect((await (await open()).setFtp(ftp)).ok).toBe(false);
  });
});

describe("First-run setup", () => {
  const TODAY = "2026-11-07";

  it("is needed when no Profile has been saved", async () => {
    expect((await open()).needsSetup).toBe(true);
  });

  it("is not needed once the Rider has completed it, even across reloads", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    expect(await library.completeSetup({ ftp: "250" }, TODAY)).toEqual({
      ok: true,
    });
    expect(library.needsSetup).toBe(false);
    expect(library.ftp).toBe(250);
    expect((await Library.open(store, counter())).needsSetup).toBe(false);
  });

  it("skipping everything saves an empty Profile and does not reappear", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.completeSetup({}, TODAY);
    expect(library.needsSetup).toBe(false);
    const reopened = await Library.open(store, counter());
    expect(reopened.needsSetup).toBe(false);
    expect(reopened.ftp).toBeNull();
  });

  it("an invalid entry stores nothing and setup stays needed", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    expect((await library.completeSetup({ ftp: "9999" }, TODAY)).ok).toBe(
      false,
    );
    expect((await Library.open(store, counter())).needsSetup).toBe(true);
  });

  it("an existing Profile saved by Settings counts as set up", async () => {
    const store = memoryLibraryStore();
    await (await open(store)).setFtp(250);
    expect((await Library.open(store, counter())).needsSetup).toBe(false);
  });
});

describe("Appearance", () => {
  it("is System until chosen, and an old Profile without it still opens", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ftp: 230 });
    const library = await Library.open(store, counter());
    expect(library.theme).toBe("system");
  });

  it("remembers the choice; a reload has no FTP", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.setRider({ ftp: "250" }, "2026-11-07");
    await library.setTheme("light");
    await library.setRider({ ftp: "260" }, "2026-11-07");
    const reloaded = await Library.open(store, counter());
    expect(reloaded.theme).toBe("light");
    expect(reloaded.ftp).toBeNull();
  });
});

describe("Builder mode", () => {
  it("is Text until chosen, and an old Profile without it still opens", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ftp: 230 });
    const library = await Library.open(store, counter());
    expect(library.builderMode).toBe("text");
  });

  it("remembers the last-used mode; a reload has no FTP", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.setRider({ ftp: "250" }, "2026-11-07");
    await library.setBuilderMode("visual");
    await library.setRider({ ftp: "260" }, "2026-11-07");
    const reloaded = await Library.open(store, counter());
    expect(reloaded.builderMode).toBe("visual");
    expect(reloaded.ftp).toBeNull();
  });
});

describe("Welcome", () => {
  it("is needed on first run, and not again once chosen, even across reloads", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    expect(library.needsWelcome).toBe(true);
    await library.markWelcomed();
    expect(library.needsWelcome).toBe(false);
    const reopened = await open(store);
    expect(reopened.needsWelcome).toBe(false);
    expect(reopened.needsSetup).toBe(true);
  });

  it("is not shown to a Rider who already has a Profile", async () => {
    const store = memoryLibraryStore();
    await (await open(store)).completeSetup({ ftp: "250" }, "2026-11-07");
    expect((await open(store)).needsWelcome).toBe(false);
  });
});

describe("Help removal", () => {
  it("keeps no hint state in the Library", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    for (const name of ["showHint", "dismissHint", "isHintShown"]) {
      expect(name in library).toBe(false);
    }
  });
});

describe("Leaving the setup wizard early", () => {
  const today = "2026-11-07";
  it("keeps power, heart-rate and weight entered before leaving in this Library only", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(store, () => "id");
    const { kept } = await library.keepPartialSetup(
      { ftp: "250", weight: "70.5", thresholdHeartRate: "170" },
      today,
    );
    expect(kept).toEqual(["ftp", "weight", "thresholdHeartRate"]);
    expect(library.ftp).toBe(250);
    expect(library.riderWeight).toBe(70.5);
    expect(library.thresholdHeartRate).toBe(170);
    const reopened = await Library.open(store, () => "id");
    expect(reopened.ftp).toBeNull();
    expect(reopened.riderWeight).toBe(75);
    expect(reopened.thresholdHeartRate).toBeNull();
  });

  it("drops blank and invalid entries without refusing the valid ones", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    const { kept } = await library.keepPartialSetup(
      { ftp: "9999", weight: "70", thresholdHeartRate: "" },
      today,
    );
    expect(kept).toEqual(["weight"]);
    expect(library.ftp).toBeNull();
    expect(library.riderWeight).toBe(70);
  });

  it("saves nothing when nothing valid was entered", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.keepPartialSetup({ ftp: "" }, today);
    expect(library.needsSetup).toBe(true);
  });
});

describe("1986 the Library leaves the device stores alone", () => {
  it("1986-S1 old Workouts and plans are not read and stay untouched", async () => {
    const store = memoryLibraryStore();
    const w = { id: "w1", name: "Old Tempo", text: "-20m 85%" };
    const p = {
      date: "2027-01-04",
      name: "Old Tempo",
      text: "-20m 85%",
      load: 30,
    };
    await store.putWorkout(w);
    await store.putPlan(p);
    const lib = await Library.open(
      store,
      () => "n1",
      () => "2027-01-01",
    );
    expect(lib.workouts).toEqual([]);
    expect(lib.plans).toEqual([]);
    expect(lib.find("w1")).toBeUndefined();
    await lib.planWorkout("2027-01-04", "New", "-10m 90%");
    await lib.removePlan("2027-01-04");
    await lib.delete("w1");
    await lib.replaceAll({ ftp: 200 }, [], []);
    expect(await store.listWorkouts()).toEqual([w]);
    expect(await store.listPlans()).toEqual([p]);
  });

  it("1986-S2 creating and planning write nothing to the stores", async () => {
    const store = memoryLibraryStore();
    const lib = await Library.open(
      store,
      () => "n1",
      () => "2027-01-01",
    );
    await lib.setFtp(200);
    const c = await lib.create("Tempo", "-20m 85%");
    const pl = await lib.planWorkout("2027-01-04", "Tempo", "-20m 85%");
    await lib.setFtp(250);
    await lib.replaceAll(
      { ftp: 250 },
      [{ id: "r1", name: "Restored", text: "-10m 95%" }],
      [{ date: "2027-01-05", name: "Restored", text: "-10m 95%", load: 20 }],
    );
    expect(c.ok).toBe(true);
    expect(pl.ok).toBe(true);
    expect(await store.listWorkouts()).toEqual([]);
    expect(await store.listPlans()).toEqual([]);
  });
});

describe("2009 the device keeps no profile values of its own", () => {
  const old = {
    ftp: 250,
    riderWeight: 70,
    wPrime: 22,
    thresholdHeartRate: 160,
    birthYear: 1980,
    compareWith: "men",
    startingForm: { fitness: 40, fatigue: 30, asOf: "2030-01-01" },
    theme: "dark",
    builderMode: "visual",
    welcomed: true,
    uploadedRides: ["r1"],
  } as const;

  it("2009-S1 opening ignores the stored profile values and keeps the device choices", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ...old });
    const lib = await Library.open(store, () => "id");
    expect([
      lib.ftp,
      lib.wPrime,
      lib.riderWeight,
      lib.riderWeightSet,
      lib.thresholdHeartRate,
      lib.birthYear,
      lib.compareWith,
      lib.startingForm,
    ]).toEqual([null, 20, 75, false, null, null, null, null]);
    expect(lib.theme).toBe("dark");
    expect(lib.builderMode).toBe("visual");
    expect(lib.needsWelcome).toBe(false);
    expect(lib.isUploaded("r1")).toBe(true);
    expect(lib.profileData).toEqual({
      ftp: null,
      theme: "dark",
      builderMode: "visual",
      welcomed: true,
      uploadedRides: ["r1"],
    });
  });

  it("2009-S2 saving changes only the device choices and leaves old values stored", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ...old });
    const lib = await Library.open(store, () => "id");
    await lib.setTheme("light");
    await lib.setFtp(300);
    await lib.setRider({ ftp: "310", weight: "65" }, "2030-01-02");
    await lib.keepPartialSetup({ thresholdHeartRate: "170" }, "2030-01-02");
    await lib.markUploaded("r2");
    expect(await store.getProfile()).toEqual({
      ...old,
      theme: "light",
      uploadedRides: ["r1", "r2"],
    });
    const fresh = memoryLibraryStore();
    const empty = await Library.open(fresh, () => "id");
    await empty.setFtp(200);
    await empty.setRiderWeight(70);
    await empty.completeSetup(
      { ftp: "250", thresholdHeartRate: "165" },
      "2030-01-02",
    );
    expect(await fresh.getProfile()).toEqual({ ftp: null });
  });
});
