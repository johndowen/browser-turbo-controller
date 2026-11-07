/**
 * The Workout Library and the Rider's profile. Both live behind a storage port
 * so the browser can keep them in IndexedDB while tests use memory. Every
 * change is written through to the store before it is visible, so a reload
 * sees exactly what the Rider saw. An invalid Workout is never stored.
 */
import { DEFAULT_RIDER_WEIGHT, MAX_RIDER_WEIGHT, MIN_RIDER_WEIGHT } from "./virtualSpeed.js";
import { parseWorkout, type WorkoutError } from "./workout.js";

export interface StoredWorkout {
  readonly id: string;
  readonly name: string;
  /** The Workout notation exactly as the Rider wrote it. */
  readonly text: string;
}

/** The single profile per browser. */
export interface Profile {
  readonly ftp: number | null;
  /** Rider weight in kilograms, for Virtual Speed. Absent in profiles saved before it existed. */
  readonly riderWeight?: number;
  /** intervals.icu athlete ID and API key. Stored only in this browser, never exported (ADR 0005). */
  readonly intervals?: { readonly athleteId: string; readonly apiKey: string };
  /** Ride File ids already uploaded to intervals.icu. */
  readonly uploadedRides?: readonly string[];
}

export interface LibraryStore {
  listWorkouts(): Promise<StoredWorkout[]>;
  putWorkout(workout: StoredWorkout): Promise<void>;
  deleteWorkout(id: string): Promise<void>;
  getProfile(): Promise<Profile | null>;
  putProfile(profile: Profile): Promise<void>;
}

export type SaveResult =
  | { readonly ok: true; readonly workout: StoredWorkout }
  | { readonly ok: false; readonly errors: readonly WorkoutError[] };

export type FtpResult = { readonly ok: true } | { readonly ok: false; readonly message: string };
export type WeightResult = FtpResult;

export interface WorkoutFile {
  readonly filename: string;
  readonly text: string;
}

const MAX_FTP = 2000;
const FILE_EXTENSION = ".txt";

function validate(name: string, text: string): readonly WorkoutError[] {
  const errors: WorkoutError[] = [];
  if (name.trim() === "") errors.push({ line: 0, message: "The Workout needs a name" });
  const parsed = parseWorkout(text);
  if (!parsed.ok) errors.push(...parsed.errors);
  return errors;
}

const byName = (a: StoredWorkout, b: StoredWorkout) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id);

export class Library {
  private constructor(
    private readonly store: LibraryStore,
    private readonly newId: () => string,
    private list: StoredWorkout[],
    private profile: Profile,
  ) {}

  static async open(store: LibraryStore, newId: () => string): Promise<Library> {
    const [workouts, profile] = await Promise.all([store.listWorkouts(), store.getProfile()]);
    return new Library(store, newId, workouts.sort(byName), profile ?? { ftp: null });
  }

  /** The saved Workouts, ordered by name. */
  get workouts(): readonly StoredWorkout[] {
    return this.list;
  }

  get ftp(): number | null {
    return this.profile.ftp;
  }

  /** The Rider's weight in kilograms, defaulting until the Rider sets it. */
  get riderWeight(): number {
    return this.profile.riderWeight ?? DEFAULT_RIDER_WEIGHT;
  }

  /** The intervals.icu credentials, or null until the Rider has saved both. */
  get intervalsCredentials(): { readonly athleteId: string; readonly apiKey: string } | null {
    return this.profile.intervals ?? null;
  }

  isUploaded(rideId: string): boolean {
    return this.profile.uploadedRides?.includes(rideId) ?? false;
  }

  async markUploaded(rideId: string): Promise<void> {
    if (this.isUploaded(rideId)) return;
    const profile = { ...this.profile, uploadedRides: [...(this.profile.uploadedRides ?? []), rideId] };
    await this.store.putProfile(profile);
    this.profile = profile;
  }

  /** Saves the credentials; both empty clears them. */
  async setIntervalsCredentials(athleteId: string, apiKey: string): Promise<FtpResult> {
    const id = athleteId.trim();
    const key = apiKey.trim();
    const { intervals: _old, ...rest } = this.profile;
    if (id === "" && key === "") {
      await this.store.putProfile(rest);
      this.profile = rest;
      return { ok: true };
    }
    if (id === "" || key === "") return { ok: false, message: "Enter both the athlete ID and the API key" };
    const profile = { ...rest, intervals: { athleteId: id, apiKey: key } };
    await this.store.putProfile(profile);
    this.profile = profile;
    return { ok: true };
  }

  find(id: string): StoredWorkout | undefined {
    return this.list.find((w) => w.id === id);
  }

  create(name: string, text: string): Promise<SaveResult> {
    return this.save({ id: this.newId(), name, text });
  }

  update(id: string, name: string, text: string): Promise<SaveResult> {
    if (!this.find(id)) {
      return Promise.resolve({ ok: false, errors: [{ line: 0, message: "That Workout is no longer in the Library" }] });
    }
    return this.save({ id, name, text });
  }

  async duplicate(id: string): Promise<StoredWorkout | null> {
    const original = this.find(id);
    if (!original) return null;
    const result = await this.create(`${original.name} (copy)`, original.text);
    return result.ok ? result.workout : null;
  }

  async delete(id: string): Promise<void> {
    await this.store.deleteWorkout(id);
    this.list = this.list.filter((w) => w.id !== id);
  }

  /** A Workout as a plain text file: the notation as written, named after the Workout. */
  static exportWorkout(workout: StoredWorkout): WorkoutFile {
    return { filename: `${workout.name.replace(/[/\\:*?"<>|]/g, "-")}${FILE_EXTENSION}`, text: workout.text };
  }

  /** Adds a Workout from a plain text file, taking its name from the file name. */
  importWorkout(filename: string, text: string): Promise<SaveResult> {
    const name = filename.toLowerCase().endsWith(FILE_EXTENSION) ? filename.slice(0, -FILE_EXTENSION.length) : filename;
    return this.create(name, text);
  }

  async setFtp(ftp: number): Promise<FtpResult> {
    if (!Number.isInteger(ftp) || ftp < 1 || ftp > MAX_FTP) {
      return { ok: false, message: `FTP must be a whole number of watts between 1 and ${MAX_FTP}` };
    }
    const profile = { ...this.profile, ftp };
    await this.store.putProfile(profile);
    this.profile = profile;
    return { ok: true };
  }

  async setRiderWeight(kilograms: number): Promise<WeightResult> {
    if (!Number.isFinite(kilograms) || kilograms < MIN_RIDER_WEIGHT || kilograms > MAX_RIDER_WEIGHT) {
      return { ok: false, message: `Weight must be between ${MIN_RIDER_WEIGHT} and ${MAX_RIDER_WEIGHT} kg` };
    }
    const profile = { ...this.profile, riderWeight: kilograms };
    await this.store.putProfile(profile);
    this.profile = profile;
    return { ok: true };
  }

  private async save(draft: StoredWorkout): Promise<SaveResult> {
    const errors = validate(draft.name, draft.text);
    if (errors.length > 0) return { ok: false, errors };
    const workout = { ...draft, name: draft.name.trim() };
    await this.store.putWorkout(workout);
    this.list = [...this.list.filter((w) => w.id !== workout.id), workout].sort(byName);
    return { ok: true, workout };
  }
}

/** A LibraryStore held in memory, for tests and as a reference for adapters. */
export function memoryLibraryStore(): LibraryStore {
  const workouts = new Map<string, StoredWorkout>();
  let profile: Profile | null = null;
  return {
    listWorkouts: async () => [...workouts.values()],
    putWorkout: async (w) => void workouts.set(w.id, { ...w }),
    deleteWorkout: async (id) => void workouts.delete(id),
    getProfile: async () => profile,
    putProfile: async (p) => void (profile = { ...p }),
  };
}
