// Behaviour tests for the Workout Library and the Rider's profile, driven
// through the core seam with an in-memory store standing in for IndexedDB.
import { describe, expect, it } from "vitest";
import { Library, memoryLibraryStore, type LibraryStore } from "./index.js";

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

const open = (store: LibraryStore = memoryLibraryStore()) => Library.open(store, counter());

const created = async (library: Library, name: string, text: string) => {
  const result = await library.create(name, text);
  if (!result.ok) throw new Error(`expected a saved Workout: ${JSON.stringify(result.errors)}`);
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
    expect(library.workouts.map((w) => w.name)).toEqual(["Anaerobic", "Base", "sweet spot"]);
  });

  it("survives a reload: a new Library on the same store sees the same Workouts", async () => {
    const store = memoryLibraryStore();
    const first = await open(store);
    const saved = await created(first, "Threshold", "-10m 95%");
    const reloaded = await Library.open(store, counter());
    expect(reloaded.workouts).toEqual([saved]);
  });

  it("refuses to save an invalid Workout, with line-numbered errors", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    const result = await library.create("Broken", "-10m 95%\n-10 fast");
    expect(result).toEqual({ ok: false, errors: [{ line: 2, message: expect.any(String) }] });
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
    expect((await created(library, "  Threshold ", "-10m 95%")).name).toBe("Threshold");
  });

  it("edits a Workout's name and text in place", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    const saved = await created(library, "Threshold", "-10m 95%");
    const result = await library.update(saved.id, "Over-unders", "-2m 95%\n-1m 105%");
    expect(result.ok).toBe(true);
    const expected = [{ id: saved.id, name: "Over-unders", text: "-2m 95%\n-1m 105%" }];
    expect(library.workouts).toEqual(expected);
    expect((await Library.open(store, counter())).workouts).toEqual(expected);
  });

  it("refuses an invalid edit and keeps the saved Workout", async () => {
    const library = await open();
    const saved = await created(library, "Threshold", "-10m 95%");
    expect((await library.update(saved.id, "Threshold", "nonsense")).ok).toBe(false);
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
    expect(copy).toEqual({ id: "id-2", name: "Threshold (copy)", text: "-10m 95%" });
    expect(library.workouts).toHaveLength(2);
  });

  it("deletes a Workout, and the deletion survives a reload", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    const keep = await created(library, "Keep", "-10m 95%");
    const drop = await created(library, "Drop", "-10m 95%");
    await library.delete(drop.id);
    expect(library.workouts).toEqual([keep]);
    expect((await Library.open(store, counter())).workouts).toEqual([keep]);
  });
});

describe("Workout text export and import", () => {
  it("exports a Workout as a plain text file named after it", async () => {
    const library = await open();
    const saved = await created(library, "Threshold", "Warmup\n-10m ramp 30-80%");
    expect(Library.exportWorkout(saved)).toEqual({ filename: "Threshold.txt", text: "Warmup\n-10m ramp 30-80%" });
  });

  it("an exported file imports back to an identical Workout", async () => {
    const library = await open();
    const saved = await created(library, "VO2 5x3", "Warmup\n-10m ramp 30-80%\n\nSets 5x\n-3m 115%\n-3m 50%\n");
    const file = Library.exportWorkout(saved);
    const result = await library.importWorkout(file.filename, file.text);
    if (!result.ok) throw new Error("expected the import to succeed");
    expect({ name: result.workout.name, text: result.workout.text }).toEqual({ name: saved.name, text: saved.text });
    expect(result.workout.id).not.toBe(saved.id);
  });

  it("replaces characters a file name cannot hold", () => {
    const file = Library.exportWorkout({ id: "x", name: "Over/unders: 3x", text: "-1m 100%" });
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

  it("stores the FTP once and keeps it across reloads", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    expect(await library.setFtp(250)).toEqual({ ok: true });
    expect(library.ftp).toBe(250);
    expect((await Library.open(store, counter())).ftp).toBe(250);
  });

  it("the FTP stays editable", async () => {
    const library = await open();
    await library.setFtp(250);
    await library.setFtp(262);
    expect(library.ftp).toBe(262);
  });

  it.each([0, -5, 2.5, Number.NaN, 5000])("refuses an FTP of %s", async (ftp) => {
    const library = await open();
    await library.setFtp(250);
    const result = await library.setFtp(ftp);
    expect(result.ok).toBe(false);
    expect(library.ftp).toBe(250);
  });
});
