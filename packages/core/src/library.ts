// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup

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
  type RiderField,
  validateRider,
} from "./profile.js";
import { findStarterWorkout } from "./starterWorkouts.js";
import { DEFAULT_THEME_CHOICE, type ThemeChoice } from "./theme.js";
import { DEFAULT_RIDER_WEIGHT } from "./virtualSpeed.js";
import { parseWorkout, type WorkoutError } from "./workout.js";
import { DEFAULT_W_PRIME } from "./wPrimeBalance.js";

export interface StoredWorkout {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

export type StartingForm = {
  readonly fitness: number;
  readonly fatigue: number;
  readonly asOf: string;
};

export type BuilderMode = "visual" | "text";

export interface Profile {
  readonly ftp: number | null;
  readonly riderWeight?: number;
  readonly birthYear?: number;
  readonly compareWith?: "men" | "women";
  readonly wPrime?: number;
  readonly thresholdHeartRate?: number;
  readonly startingForm?: StartingForm;
  readonly theme?: ThemeChoice;
  readonly builderMode?: BuilderMode;
  readonly welcomed?: boolean;
  readonly intervals?: { readonly athleteId: string; readonly apiKey: string };
  readonly uploadedRides?: readonly string[];
}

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

const ANY_DATE = "9999-12-31";
const FILE_EXTENSION = ".txt";

function validate(
  name: string,
  text: string,
  thresholdHeartRate: number | null,
): readonly WorkoutError[] {
  const errors: WorkoutError[] = [];
  if (name.trim() === "")
    errors.push({ line: 0, message: "The Workout needs a name" });
  const parsed = parseWorkout(text, thresholdHeartRate);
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
    private readonly kept: Partial<Profile>,
  ) {}

  static async open(
    store: LibraryStore,
    newId: () => string,
    today: () => string = () => localDay(Date.now()),
  ): Promise<Library> {
    const profile = await store.getProfile();
    const {
      ftp: _ftp,
      riderWeight: _riderWeight,
      birthYear: _birthYear,
      compareWith: _compareWith,
      wPrime: _wPrime,
      thresholdHeartRate: _thresholdHeartRate,
      startingForm: _startingForm,
      ...device
    } = profile ?? { ftp: null };
    const {
      theme: _theme,
      builderMode: _builderMode,
      welcomed: _welcomed,
      intervals: _intervals,
      uploadedRides: _uploadedRides,
      ...kept
    } = profile ?? { ftp: null };
    return new Library(
      store,
      newId,
      [],
      { ...device, ftp: null },
      profile !== null && !isWelcomeOnly(profile),
      [],
      today,
      kept,
    );
  }

  get plans(): readonly PlannedWorkout[] {
    return this.plansList;
  }

  async planWorkout(
    date: string,
    name: string,
    text: string,
    options: { readonly replace?: boolean } = {},
  ): Promise<PlanResult> {
    if (!isValidDate(date)) return planRefused(BAD_PLAN_DATE);
    const errors = validate(name, text, this.thresholdHeartRate);
    if (errors.length > 0)
      return planRefused(errors[0]?.message ?? "Invalid Workout");
    if (this.plansList.some((p) => p.date === date) && !options.replace)
      return planRefused(OCCUPIED_PLAN_DATE, true);
    const plan = {
      date,
      name: name.trim(),
      text,
      load: estimatePlanLoad(text, this.ftp, this.thresholdHeartRate),
    };
    await this.putPlan(plan);
    return { ok: true, plan };
  }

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
    this.plansList = this.plansList.filter((p) => p.date !== date);
  }

  private stored(profile: Profile): Profile {
    const {
      ftp: _ftp,
      riderWeight: _riderWeight,
      birthYear: _birthYear,
      compareWith: _compareWith,
      wPrime: _wPrime,
      thresholdHeartRate: _thresholdHeartRate,
      startingForm: _startingForm,
      ...rest
    } = profile;
    return { ...rest, ftp: null, ...this.kept };
  }

  private async putPlan(plan: PlannedWorkout): Promise<void> {
    this.plansList = [
      ...this.plansList.filter((p) => p.date !== plan.date),
      plan,
    ].sort(byPlanDate);
  }

  private async reestimatePlans(): Promise<void> {
    const today = this.today();
    for (const plan of this.plansList) {
      if (plan.date < today) continue;
      const load = estimatePlanLoad(
        plan.text,
        this.ftp,
        this.thresholdHeartRate,
      );
      if (load !== plan.load) await this.putPlan({ ...plan, load });
    }
  }

  get workouts(): readonly StoredWorkout[] {
    return this.list;
  }

  get needsWelcome(): boolean {
    return !this.profile.welcomed && !this.profileSaved;
  }

  async markWelcomed(): Promise<void> {
    const profile = { ...this.profile, welcomed: true };
    await this.store.putProfile(this.stored(profile));
    this.profile = profile;
  }

  get needsSetup(): boolean {
    return !this.profileSaved;
  }

  completeSetup(entry: RiderEntry, today: string): Promise<RiderSaveResult> {
    return this.setRider(entry, today);
  }

  get profileData(): Profile {
    return this.profile;
  }

  get ftp(): number | null {
    return this.profile.ftp;
  }

  get wPrime(): number {
    return this.profile.wPrime ?? DEFAULT_W_PRIME;
  }

  get riderWeight(): number {
    return this.profile.riderWeight ?? DEFAULT_RIDER_WEIGHT;
  }

  get riderWeightSet(): boolean {
    return this.profile.riderWeight !== undefined;
  }

  get birthYear(): number | null {
    return this.profile.birthYear ?? null;
  }

  get compareWith(): "men" | "women" | null {
    return this.profile.compareWith ?? null;
  }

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
    await this.store.putProfile(this.stored(profile));
    this.profile = profile;
    this.profileSaved = true;
  }

  async setIntervalsCredentials(
    athleteId: string,
    apiKey: string,
  ): Promise<FtpResult> {
    const id = athleteId.trim();
    const key = apiKey.trim();
    const { intervals: _old, ...rest } = this.profile;
    if (id === "" && key === "") {
      await this.store.putProfile(this.stored(rest));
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
    await this.store.putProfile(this.stored(profile));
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

  async saveStarterWorkout(starterId: string): Promise<StoredWorkout | null> {
    const starter = findStarterWorkout(starterId);
    if (!starter) return null;
    const result = await this.create(starter.name, starter.text);
    return result.ok ? result.workout : null;
  }

  async delete(id: string): Promise<void> {
    this.list = this.list.filter((w) => w.id !== id);
  }

  static exportWorkout(workout: StoredWorkout): WorkoutFile {
    return {
      filename: `${workout.name.replace(/[/\\:*?"<>|]/g, "-")}${FILE_EXTENSION}`,
      text: workout.text,
    };
  }

  importWorkout(filename: string, text: string): Promise<SaveResult> {
    const name = filename.toLowerCase().endsWith(FILE_EXTENSION)
      ? filename.slice(0, -FILE_EXTENSION.length)
      : filename;
    return this.create(name, text);
  }

  get theme(): ThemeChoice {
    return this.profile.theme ?? DEFAULT_THEME_CHOICE;
  }

  async setTheme(theme: ThemeChoice): Promise<void> {
    await this.patch({ theme });
  }

  get builderMode(): BuilderMode {
    return this.profile.builderMode ?? "text";
  }

  async setBuilderMode(builderMode: BuilderMode): Promise<void> {
    await this.patch({ builderMode });
  }

  get thresholdHeartRate(): number | null {
    return this.profile.thresholdHeartRate ?? null;
  }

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

  async replaceAll(
    profile: Profile,
    workouts: readonly StoredWorkout[],
    plans: readonly PlannedWorkout[] = [],
  ): Promise<void> {
    this.list = [...workouts].sort(byName);
    this.plansList = [];
    for (const p of plans) await this.putPlan(p);
    await this.replaceProfile(profile);
  }

  private patch(change: Partial<Profile>): Promise<{ readonly ok: true }> {
    return this.replaceProfile({ ...this.profile, ...change });
  }

  private async replaceProfile(
    profile: Profile,
  ): Promise<{ readonly ok: true }> {
    await this.store.putProfile(this.stored(profile));
    this.profile = profile;
    this.profileSaved = true;
    await this.reestimatePlans();
    return { ok: true };
  }

  async setRider(entry: RiderEntry, today: string): Promise<RiderSaveResult> {
    const result = validateRider(entry, today);
    if (!result.ok) return result;
    const { values } = result;
    const {
      ftp: _f,
      riderWeight: _w,
      birthYear: _b,
      compareWith: _c,
      wPrime: _k,
      thresholdHeartRate: _t,
      startingForm: _s,
      ...rest
    } = this.profile;
    return this.replaceProfile({
      ...rest,
      ftp: values.ftp ?? null,
      ...(values.weight !== undefined ? { riderWeight: values.weight } : {}),
      ...(values.birthYear !== undefined
        ? { birthYear: values.birthYear }
        : {}),
      ...(values.compareWith !== undefined
        ? { compareWith: values.compareWith }
        : {}),
      ...(values.wPrime !== undefined ? { wPrime: values.wPrime } : {}),
      ...(values.thresholdHeartRate !== undefined
        ? { thresholdHeartRate: values.thresholdHeartRate }
        : {}),
      ...(values.startingForm ? { startingForm: values.startingForm } : {}),
    });
  }

  async keepPartialSetup(
    entry: RiderEntry,
    today: string,
  ): Promise<{ readonly kept: readonly RiderField[] }> {
    const kept: RiderField[] = [];
    const change: {
      ftp?: number | null;
      riderWeight?: number;
      thresholdHeartRate?: number;
      startingForm?: StartingForm;
    } = {};
    const single = (field: "ftp" | "weight" | "thresholdHeartRate") => {
      const result = validateRider({ [field]: entry[field] }, today);
      return result.ok ? result.values[field] : undefined;
    };
    const ftp = single("ftp");
    if (ftp !== undefined) {
      change.ftp = ftp;
      kept.push("ftp");
    }
    const weight = single("weight");
    if (weight !== undefined) {
      change.riderWeight = weight;
      kept.push("weight");
    }
    const threshold = single("thresholdHeartRate");
    if (threshold !== undefined) {
      change.thresholdHeartRate = threshold;
      kept.push("thresholdHeartRate");
    }
    const { startingFitness, startingFatigue, startingAsOf } = entry;
    const form = validateRider(
      {
        ...(startingFitness !== undefined ? { startingFitness } : {}),
        ...(startingFatigue !== undefined ? { startingFatigue } : {}),
        ...(startingAsOf !== undefined ? { startingAsOf } : {}),
      },
      today,
    );
    if (form.ok && form.values.startingForm) {
      change.startingForm = form.values.startingForm;
      kept.push("startingFitness", "startingFatigue");
    }
    if (kept.length > 0) await this.patch(change);
    return { kept };
  }

  private async save(draft: StoredWorkout): Promise<SaveResult> {
    const errors = validate(draft.name, draft.text, this.thresholdHeartRate);
    if (errors.length > 0) return { ok: false, errors };
    const workout = { ...draft, name: draft.name.trim() };
    this.list = [...this.list.filter((w) => w.id !== workout.id), workout].sort(
      byName,
    );
    return { ok: true, workout };
  }
}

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
