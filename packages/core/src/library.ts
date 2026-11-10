// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
/**
 * The Workout Library and the Rider's profile. Both live behind a storage port
 * so the browser can keep them in IndexedDB while tests use memory. Every
 * change is written through to the store before it is visible, so a reload
 * sees exactly what the Rider saw. An invalid Workout is never stored.
 */

import { localDay } from "./fitness.js";
import {
  BAD_PLAN_DATE,
  byPlanDate,
  estimatePlanLoad,
  OCCUPIED_PLAN_DATE,
  type PlannedWorkout,
  type PlanResult,
  planRefused,
} from "./plannedWorkouts.js";
import {
  isValidDate,
  type RiderEntry,
  type RiderError,
  validateRider,
} from "./profile.js";
import { findStarterWorkout } from "./starterWorkouts.js";
import { DEFAULT_THEME_CHOICE, type ThemeChoice } from "./theme.js";
import { DEFAULT_RIDER_WEIGHT } from "./virtualSpeed.js";
import { parseWorkout, type WorkoutError } from "./workout.js";

export interface StoredWorkout {
  readonly id: string;
  readonly name: string;
  /** The Workout notation exactly as the Rider wrote it. */
  readonly text: string;
}

/** The single profile per browser. */
/** Fitness and Fatigue the Rider started with, and the date they apply to. */
export type StartingForm = {
  readonly fitness: number;
  readonly fatigue: number;
  readonly asOf: string;
};

/** Which way the Rider edits a Workout in the builder. */
export type BuilderMode = "visual" | "text";

/** The screens that show a first-use hint. */
export const HINT_SCREENS = [
  "home",
  "workouts",
  "calendar",
  "fitness",
  "settings",
] as const;
export type HintScreen = (typeof HINT_SCREENS)[number];

export interface Profile {
  readonly ftp: number | null;
  /** Rider weight in kilograms, for Virtual Speed. Absent in profiles saved before it existed. */
  readonly riderWeight?: number;
  /** Threshold Heart Rate in bpm, for Outdoor Rides without power. Absent in profiles saved before it existed. */
  readonly thresholdHeartRate?: number;
  readonly startingForm?: StartingForm;
  /** Appearance. Absent in profiles saved before it existed, which means System. */
  readonly theme?: ThemeChoice;
  /** The builder's last-used mode. Absent in profiles saved before it existed, which means Text. */
  readonly builderMode?: BuilderMode;
  /** True once the Rider has chosen on the Welcome screen. Absent in older profiles. */
  readonly welcomed?: boolean;
  /** Screens whose first-use hint the Rider dismissed. Absent in older profiles, which means every hint shows. */
  readonly hintsDismissed?: readonly HintScreen[];
  /** intervals.icu athlete ID and API key. Stored only in this browser, never exported (ADR 0005). */
  readonly intervals?: { readonly athleteId: string; readonly apiKey: string };
  /** Ride File ids already uploaded to intervals.icu. */
  readonly uploadedRides?: readonly string[];
}

/** A Profile holding nothing but the Welcome choice is not a saved Profile. */
const isWelcomeOnly = (p: Profile): boolean =>
  p.welcomed === true &&
  Object.keys(p).every(
    (k) =>
      k === "welcomed" ||
      k === "hintsDismissed" ||
      (k === "ftp" && p.ftp === null),
  );

export interface LibraryStore {
  listWorkouts(): Promise<StoredWorkout[]>;
  putWorkout(workout: StoredWorkout): Promise<void>;
  deleteWorkout(id: string): Promise<void>;
  getProfile(): Promise<Profile | null>;
  putProfile(profile: Profile): Promise<void>;
  /** Removes the Profile entirely, so the Library reads as never set up. */
  clearProfile(): Promise<void>;
  listPlans(): Promise<PlannedWorkout[]>;
  putPlan(plan: PlannedWorkout): Promise<void>;
  deletePlan(date: string): Promise<void>;
}

export type SaveResult =
  | { readonly ok: true; readonly workout: StoredWorkout }
  | { readonly ok: false; readonly errors: readonly WorkoutError[] };

export type FtpResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };
export type WeightResult = FtpResult;
export type RiderSaveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errors: readonly RiderError[] };

export interface WorkoutFile {
  readonly filename: string;
  readonly text: string;
}

/** Date handed to validation when no date is involved. */
const ANY_DATE = "9999-12-31";
const FILE_EXTENSION = ".txt";

function validate(name: string, text: string): readonly WorkoutError[] {
  const errors: WorkoutError[] = [];
  if (name.trim() === "")
    errors.push({ line: 0, message: "The Workout needs a name" });
  const parsed = parseWorkout(text);
  if (!parsed.ok) errors.push(...parsed.errors);
  return errors;
}

const byName = (a: StoredWorkout, b: StoredWorkout) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
  a.id.localeCompare(b.id);

export class Library {
  private constructor(
    private readonly store: LibraryStore,
    private readonly newId: () => string,
    private list: StoredWorkout[],
    private profile: Profile,
    private profileSaved: boolean,
    private plansList: PlannedWorkout[],
    private readonly today: () => string,
  ) {}

  static async open(
    store: LibraryStore,
    newId: () => string,
    today: () => string = () => localDay(Date.now()),
  ): Promise<Library> {
    const [workouts, profile, plans] = await Promise.all([
      store.listWorkouts(),
      store.getProfile(),
      store.listPlans(),
    ]);
    return new Library(
      store,
      newId,
      workouts.sort(byName),
      profile ?? { ftp: null },
      profile !== null && !isWelcomeOnly(profile),
      plans.sort(byPlanDate),
      today,
    );
  }

  /** The Planned Workouts, oldest date first. */
  get plans(): readonly PlannedWorkout[] {
    return this.plansList;
  }

  /**
   * Plans a copy of a Workout's name and text on a date. An occupied date is
   * only replaced when `replace` is true (the Rider has confirmed).
   */
  async planWorkout(
    date: string,
    name: string,
    text: string,
    options: { readonly replace?: boolean } = {},
  ): Promise<PlanResult> {
    if (!isValidDate(date)) return planRefused(BAD_PLAN_DATE);
    const errors = validate(name, text);
    if (errors.length > 0)
      return planRefused(errors[0]?.message ?? "Invalid Workout");
    if (this.plansList.some((p) => p.date === date) && !options.replace)
      return planRefused(OCCUPIED_PLAN_DATE, true);
    const plan = {
      date,
      name: name.trim(),
      text,
      load: estimatePlanLoad(text, this.ftp),
    };
    await this.putPlan(plan);
    return { ok: true, plan };
  }

  /** Plans a Starter Workout the same way as any other Workout. */
  planStarterWorkout(
    date: string,
    starterId: string,
    options: { readonly replace?: boolean } = {},
  ): Promise<PlanResult> {
    const starter = findStarterWorkout(starterId);
    if (!starter)
      return Promise.resolve(
        planRefused("That Starter Workout does not exist"),
      );
    return this.planWorkout(date, starter.name, starter.text, options);
  }

  /** Moves a plan to another date. An occupied target needs `replace`. */
  async movePlan(
    from: string,
    to: string,
    options: { readonly replace?: boolean } = {},
  ): Promise<PlanResult> {
    const plan = this.plansList.find((p) => p.date === from);
    if (!plan) return planRefused("There is no Planned Workout on that day");
    if (!isValidDate(to)) return planRefused(BAD_PLAN_DATE);
    if (from === to) return { ok: true, plan };
    if (this.plansList.some((p) => p.date === to) && !options.replace)
      return planRefused(OCCUPIED_PLAN_DATE, true);
    const moved = { ...plan, date: to };
    await this.putPlan(moved);
    await this.removePlan(from);
    return { ok: true, plan: moved };
  }

  async removePlan(date: string): Promise<void> {
    await this.store.deletePlan(date);
    this.plansList = this.plansList.filter((p) => p.date !== date);
  }

  private async putPlan(plan: PlannedWorkout): Promise<void> {
    await this.store.putPlan(plan);
    this.plansList = [
      ...this.plansList.filter((p) => p.date !== plan.date),
      plan,
    ].sort(byPlanDate);
  }

  /** Re-estimates the Load of plans not yet past; a past plan keeps its last estimate. */
  private async reestimatePlans(): Promise<void> {
    const today = this.today();
    for (const plan of this.plansList) {
      if (plan.date < today) continue;
      const load = estimatePlanLoad(plan.text, this.ftp);
      if (load !== plan.load) await this.putPlan({ ...plan, load });
    }
  }

  /** The saved Workouts, ordered by name. */
  get workouts(): readonly StoredWorkout[] {
    return this.list;
  }

  /** True on first run, until the Rider has chosen on the Welcome screen. Riders with a saved Profile never see it. */
  get needsWelcome(): boolean {
    return !this.profile.welcomed && !this.profileSaved;
  }

  /**
   * Records the Welcome choice so it never shows again. This is not a saved
   * Profile: needsSetup stays true, so Home's "set your numbers" stays unticked.
   */
  async markWelcomed(): Promise<void> {
    const profile = { ...this.profile, welcomed: true };
    await this.store.putProfile(profile);
    this.profile = profile;
  }

  /** True until a Profile has been saved: the first-run setup flow shows only then. */
  get needsSetup(): boolean {
    return !this.profileSaved;
  }

  /**
   * Finishes first-run setup with whatever the Rider entered. An empty entry
   * (everything skipped) still saves the Profile so the flow does not reappear.
   * Invalid fields store nothing and setup stays needed.
   */
  completeSetup(entry: RiderEntry, today: string): Promise<RiderSaveResult> {
    return this.setRider(entry, today);
  }

  /** The whole Profile, for backing up. Callers must not export its credentials. */
  get profileData(): Profile {
    return this.profile;
  }

  get ftp(): number | null {
    return this.profile.ftp;
  }

  /** The Rider's weight in kilograms, defaulting until the Rider sets it. */
  get riderWeight(): number {
    return this.profile.riderWeight ?? DEFAULT_RIDER_WEIGHT;
  }

  /** The intervals.icu credentials, or null until the Rider has saved both. */
  get intervalsCredentials(): {
    readonly athleteId: string;
    readonly apiKey: string;
  } | null {
    return this.profile.intervals ?? null;
  }

  isUploaded(rideId: string): boolean {
    return this.profile.uploadedRides?.includes(rideId) ?? false;
  }

  async markUploaded(rideId: string): Promise<void> {
    if (this.isUploaded(rideId)) return;
    const profile = {
      ...this.profile,
      uploadedRides: [...(this.profile.uploadedRides ?? []), rideId],
    };
    await this.store.putProfile(profile);
    this.profile = profile;
    this.profileSaved = true;
  }

  /** Saves the credentials; both empty clears them. */
  async setIntervalsCredentials(
    athleteId: string,
    apiKey: string,
  ): Promise<FtpResult> {
    const id = athleteId.trim();
    const key = apiKey.trim();
    const { intervals: _old, ...rest } = this.profile;
    if (id === "" && key === "") {
      await this.store.putProfile(rest);
      this.profile = rest;
      this.profileSaved = true;
      return { ok: true };
    }
    if (id === "" || key === "")
      return {
        ok: false,
        message: "Enter both the athlete ID and the API key",
      };
    const profile = { ...rest, intervals: { athleteId: id, apiKey: key } };
    await this.store.putProfile(profile);
    this.profile = profile;
    this.profileSaved = true;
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
      return Promise.resolve({
        ok: false,
        errors: [
          { line: 0, message: "That Workout is no longer in the Library" },
        ],
      });
    }
    return this.save({ id, name, text });
  }

  async duplicate(id: string): Promise<StoredWorkout | null> {
    const original = this.find(id);
    if (!original) return null;
    const result = await this.create(`${original.name} (copy)`, original.text);
    return result.ok ? result.workout : null;
  }

  /**
   * Saves a copy of a Starter Workout as an ordinary Workout with its own id.
   * The Starter Workout itself is never changed. Null for an unknown id.
   */
  async saveStarterWorkout(starterId: string): Promise<StoredWorkout | null> {
    const starter = findStarterWorkout(starterId);
    if (!starter) return null;
    const result = await this.create(starter.name, starter.text);
    return result.ok ? result.workout : null;
  }

  async delete(id: string): Promise<void> {
    await this.store.deleteWorkout(id);
    this.list = this.list.filter((w) => w.id !== id);
  }

  /** A Workout as a plain text file: the notation as written, named after the Workout. */
  static exportWorkout(workout: StoredWorkout): WorkoutFile {
    return {
      filename: `${workout.name.replace(/[/\\:*?"<>|]/g, "-")}${FILE_EXTENSION}`,
      text: workout.text,
    };
  }

  /** Adds a Workout from a plain text file, taking its name from the file name. */
  importWorkout(filename: string, text: string): Promise<SaveResult> {
    const name = filename.toLowerCase().endsWith(FILE_EXTENSION)
      ? filename.slice(0, -FILE_EXTENSION.length)
      : filename;
    return this.create(name, text);
  }

  /** The Appearance choice, System until the Rider picks one. */
  get theme(): ThemeChoice {
    return this.profile.theme ?? DEFAULT_THEME_CHOICE;
  }

  async setTheme(theme: ThemeChoice): Promise<void> {
    await this.patch({ theme });
  }

  /** The builder's last-used mode, Text until the Rider picks Visual. */
  get builderMode(): BuilderMode {
    return this.profile.builderMode ?? "text";
  }

  async setBuilderMode(builderMode: BuilderMode): Promise<void> {
    await this.patch({ builderMode });
  }

  /** Whether a screen's first-use hint shows: until dismissed, and again after the "?" button. */
  isHintShown(screen: HintScreen): boolean {
    return !(this.profile.hintsDismissed ?? []).includes(screen);
  }

  async dismissHint(screen: HintScreen): Promise<void> {
    if (!this.isHintShown(screen)) return;
    await this.patch({
      hintsDismissed: [...(this.profile.hintsDismissed ?? []), screen],
    });
  }

  /** The "?" button: brings a dismissed hint back. */
  async showHint(screen: HintScreen): Promise<void> {
    if (this.isHintShown(screen)) return;
    await this.patch({
      hintsDismissed: (this.profile.hintsDismissed ?? []).filter(
        (s) => s !== screen,
      ),
    });
  }

  get thresholdHeartRate(): number | null {
    return this.profile.thresholdHeartRate ?? null;
  }

  /** The starting Fitness and Fatigue with their date, or null when the Rider has not entered them. */
  get startingForm(): StartingForm | null {
    return this.profile.startingForm ?? null;
  }

  async setFtp(ftp: number): Promise<FtpResult> {
    const result = validateRider({ ftp: String(ftp) }, ANY_DATE);
    if (!result.ok)
      return { ok: false, message: result.errors[0]?.message ?? "Invalid FTP" };
    return this.patch({ ftp: result.values.ftp ?? null });
  }

  async setRiderWeight(kilograms: number): Promise<WeightResult> {
    const result = validateRider({ weight: String(kilograms) }, ANY_DATE);
    if (!result.ok)
      return {
        ok: false,
        message: result.errors[0]?.message ?? "Invalid weight",
      };
    return this.patch(
      result.values.weight === undefined
        ? {}
        : { riderWeight: result.values.weight },
    );
  }

  /**
   * Replaces the whole Profile and every Workout, as a restore does. The
   * intervals.icu credentials are dropped: a backup never carries them.
   */
  async replaceAll(
    profile: Profile,
    workouts: readonly StoredWorkout[],
    plans: readonly PlannedWorkout[] = [],
  ): Promise<void> {
    for (const w of this.list) await this.store.deleteWorkout(w.id);
    this.list = [];
    for (const w of workouts) await this.store.putWorkout(w);
    this.list = [...workouts].sort(byName);
    for (const p of this.plansList) await this.store.deletePlan(p.date);
    this.plansList = [];
    for (const p of plans) await this.putPlan(p);
    await this.replaceProfile(profile);
  }

  /** Removes the Profile and every Workout. The Library then needs setup again. */
  async clearAll(): Promise<void> {
    for (const w of this.list) await this.store.deleteWorkout(w.id);
    this.list = [];
    for (const p of this.plansList) await this.store.deletePlan(p.date);
    this.plansList = [];
    await this.store.clearProfile();
    this.profile = { ftp: null };
    this.profileSaved = false;
  }

  private patch(change: Partial<Profile>): Promise<{ readonly ok: true }> {
    return this.replaceProfile({ ...this.profile, ...change });
  }

  private async replaceProfile(
    profile: Profile,
  ): Promise<{ readonly ok: true }> {
    await this.store.putProfile(profile);
    this.profile = profile;
    this.profileSaved = true;
    await this.reestimatePlans();
    return { ok: true };
  }

  /**
   * Saves the whole Rider section at once. Blank fields are cleared. If any
   * field is invalid nothing is stored. FTP and Threshold Heart Rate changes
   * affect future Loads only: a stored Load is never recalculated.
   */
  async setRider(entry: RiderEntry, today: string): Promise<RiderSaveResult> {
    const result = validateRider(entry, today);
    if (!result.ok) return result;
    const { values } = result;
    const {
      ftp: _f,
      riderWeight: _w,
      thresholdHeartRate: _t,
      startingForm: _s,
      ...rest
    } = this.profile;
    return this.replaceProfile({
      ...rest,
      ftp: values.ftp ?? null,
      ...(values.weight !== undefined ? { riderWeight: values.weight } : {}),
      ...(values.thresholdHeartRate !== undefined
        ? { thresholdHeartRate: values.thresholdHeartRate }
        : {}),
      ...(values.startingForm ? { startingForm: values.startingForm } : {}),
    });
  }

  private async save(draft: StoredWorkout): Promise<SaveResult> {
    const errors = validate(draft.name, draft.text);
    if (errors.length > 0) return { ok: false, errors };
    const workout = { ...draft, name: draft.name.trim() };
    await this.store.putWorkout(workout);
    this.list = [...this.list.filter((w) => w.id !== workout.id), workout].sort(
      byName,
    );
    return { ok: true, workout };
  }
}

/** A LibraryStore held in memory, for tests and as a reference for adapters. */
export function memoryLibraryStore(): LibraryStore {
  const workouts = new Map<string, StoredWorkout>();
  const plans = new Map<string, PlannedWorkout>();
  let profile: Profile | null = null;
  return {
    listPlans: async () => [...plans.values()],
    putPlan: async (p) => void plans.set(p.date, { ...p }),
    deletePlan: async (date) => void plans.delete(date),
    listWorkouts: async () => [...workouts.values()],
    putWorkout: async (w) => void workouts.set(w.id, { ...w }),
    deleteWorkout: async (id) => void workouts.delete(id),
    getProfile: async () => profile,
    putProfile: async (p) => void (profile = { ...p }),
    clearProfile: async () => void (profile = null),
  };
}
