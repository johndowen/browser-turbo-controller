import type { BuilderMode, Profile, StartingForm } from "./library.js";

export const SYNCED_SETTINGS = [
  "ftp",
  "wPrime",
  "riderWeight",
  "thresholdHeartRate",
  "startingForm",
  "builderMode",
  "genre",
  "intervals",
  "spotifyTokens",
  "appleMusicToken",
  "spotifySources",
  "appleMusicSources",
] as const;

export const SECRET_SETTINGS = [
  "intervals",
  "spotifyTokens",
  "appleMusicToken",
] as const;
export type SettingKey = (typeof SYNCED_SETTINGS)[number];
export type SettingValues = Partial<Record<SettingKey, unknown>>;

export const isSettingKey = (key: string): key is SettingKey =>
  SYNCED_SETTINGS.some((k) => k === key);

export interface SettingChange {
  readonly key: SettingKey;
  readonly value: unknown;
  readonly at: number;
}
export interface RemoteSetting {
  readonly value: unknown;
  readonly at: number;
}
export type PushResult = "accepted" | "rejected";
export interface SettingsServer {
  push(change: SettingChange): Promise<PushResult>;
  pull(): Promise<Partial<Record<SettingKey, RemoteSetting>>>;
}
export interface SyncState {
  readonly stamps: Partial<Record<SettingKey, number>>;
  readonly outbox: readonly SettingChange[];
  readonly merged: string | null;
  readonly known?: Partial<Record<SettingKey, string>>;
}
export interface SyncStateStore {
  load(): SyncState;
  save(state: SyncState): void;
}
export interface LocalSettings {
  read(): Promise<SettingValues>;
  apply(values: SettingValues): Promise<void>;
}

export const emptySyncState: SyncState = {
  stamps: {},
  outbox: [],
  merged: null,
};

export const memorySyncStateStore = (
  initial: SyncState = emptySyncState,
): SyncStateStore => {
  let state = initial;
  return {
    load: () => state,
    save: (s) => {
      state = s;
    },
  };
};

export const MAX_FUTURE_MS = 60_000;

export const backoffMs = (failures: number): number =>
  Math.min(5_000 * 2 ** Math.max(0, failures - 1), 300_000);

export function settingsOfProfile(profile: Profile | null): SettingValues {
  if (!profile) return {};
  const values: SettingValues = {};
  if (profile.ftp !== null) values.ftp = profile.ftp;
  if (profile.wPrime !== undefined) values.wPrime = profile.wPrime;
  if (profile.riderWeight !== undefined)
    values.riderWeight = profile.riderWeight;
  if (profile.thresholdHeartRate !== undefined)
    values.thresholdHeartRate = profile.thresholdHeartRate;
  if (profile.startingForm !== undefined)
    values.startingForm = profile.startingForm;
  if (profile.builderMode !== undefined)
    values.builderMode = profile.builderMode;
  if (profile.intervals !== undefined) values.intervals = profile.intervals;
  return values;
}

const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isStartingForm = (v: unknown): v is StartingForm =>
  typeof v === "object" &&
  v !== null &&
  "fitness" in v &&
  isNumber(v.fitness) &&
  "fatigue" in v &&
  isNumber(v.fatigue) &&
  "asOf" in v &&
  typeof v.asOf === "string";
const isIntervals = (v: unknown): v is { athleteId: string; apiKey: string } =>
  typeof v === "object" &&
  v !== null &&
  "athleteId" in v &&
  typeof v.athleteId === "string" &&
  "apiKey" in v &&
  typeof v.apiKey === "string";
const isBuilderMode = (v: unknown): v is BuilderMode =>
  v === "visual" || v === "text";

export function applySettingsToProfile(
  profile: Profile | null,
  values: SettingValues,
): Profile {
  const {
    ftp,
    wPrime,
    riderWeight,
    thresholdHeartRate,
    startingForm,
    builderMode,
    intervals,
    ...rest
  } = profile ?? { ftp: null };
  const pick = <T>(
    key: SettingKey,
    current: T | undefined,
    ok: (v: unknown) => v is T,
  ): T | undefined =>
    !(key in values) ? current : ok(values[key]) ? values[key] : undefined;
  const nextFtp = pick("ftp", ftp ?? undefined, isNumber);
  const nextWPrime = pick("wPrime", wPrime, isNumber);
  const weight = pick("riderWeight", riderWeight, isNumber);
  const heartRate = pick("thresholdHeartRate", thresholdHeartRate, isNumber);
  const form = pick("startingForm", startingForm, isStartingForm);
  const mode = pick("builderMode", builderMode, isBuilderMode);
  const connection = pick("intervals", intervals, isIntervals);
  return {
    ...rest,
    ftp: nextFtp ?? null,
    ...(nextWPrime !== undefined && { wPrime: nextWPrime }),
    ...(weight !== undefined && { riderWeight: weight }),
    ...(heartRate !== undefined && { thresholdHeartRate: heartRate }),
    ...(form !== undefined && { startingForm: form }),
    ...(mode !== undefined && { builderMode: mode }),
    ...(connection !== undefined && {
      intervals: { athleteId: connection.athleteId, apiKey: connection.apiKey },
    }),
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function changedSettings(
  before: SettingValues,
  after: SettingValues,
): SettingValues {
  const changes: SettingValues = {};
  for (const key of SYNCED_SETTINGS) {
    if (same(before[key], after[key])) continue;
    changes[key] = after[key] ?? null;
  }
  return changes;
}

export class SettingsSync {
  private running: Promise<boolean> | null = null;
  private failures = 0;

  constructor(
    private readonly deps: {
      readonly state: SyncStateStore;
      readonly local: LocalSettings;
      readonly now: () => number;
    },
  ) {}

  get pending(): number {
    return this.deps.state.load().outbox.length;
  }

  get retryInMs(): number {
    return backoffMs(this.failures);
  }

  edited(changes: SettingValues): void {
    const at = this.deps.now();
    const state = this.deps.state.load();
    const stamps = { ...state.stamps };
    const added: SettingChange[] = [];
    for (const key of SYNCED_SETTINGS) {
      if (!(key in changes)) continue;
      stamps[key] = at;
      added.push({ key, value: changes[key] ?? null, at });
    }
    if (added.length === 0) return;
    this.deps.state.save({
      ...state,
      stamps,
      outbox: [...state.outbox, ...added],
    });
  }

  sync(userId: string, server: SettingsServer): Promise<boolean> {
    this.running ??= this.run(userId, server)
      .then(
        (ok) => ok,
        () => false,
      )
      .then((ok) => {
        this.failures = ok ? 0 : this.failures + 1;
        this.running = null;
        return ok;
      });
    return this.running;
  }

  private async run(userId: string, server: SettingsServer): Promise<boolean> {
    await this.noticeLocalChanges(userId);
    const remote = await server.pull();
    await this.merge(userId, remote);
    return this.flush(server);
  }

  private async noticeLocalChanges(userId: string): Promise<void> {
    const state = this.deps.state.load();
    if (state.merged !== userId || !state.known) return;
    const local = await this.deps.local.read();
    const changes: SettingValues = {};
    for (const key of SYNCED_SETTINGS) {
      if (state.outbox.some((c) => c.key === key)) continue;
      if (JSON.stringify(local[key] ?? null) !== (state.known[key] ?? "null"))
        changes[key] = local[key] ?? null;
    }
    this.edited(changes);
  }

  private async merge(
    userId: string,
    remote: Partial<Record<SettingKey, RemoteSetting>>,
  ): Promise<void> {
    const state = this.deps.state.load();
    const first = state.merged !== userId;
    const seed = first || !state.known;
    const local = seed ? await this.deps.local.read() : {};
    const incoming: SettingValues = {};
    const stamps = { ...state.stamps };
    let outbox = [...state.outbox];
    for (const key of SYNCED_SETTINGS) {
      const theirs = remote[key];
      if (theirs && (first || theirs.at > (stamps[key] ?? 0))) {
        incoming[key] = theirs.value;
        stamps[key] = theirs.at;
        outbox = outbox.filter((c) => c.key !== key);
      } else if (seed && !theirs && local[key] !== undefined) {
        const at = stamps[key] ?? this.deps.now();
        stamps[key] = at;
        outbox.push({ key, value: local[key], at });
      }
    }
    if (Object.keys(incoming).length > 0) await this.deps.local.apply(incoming);
    const held = await this.deps.local.read();
    const known: Partial<Record<SettingKey, string>> = {};
    for (const key of SYNCED_SETTINGS)
      known[key] = JSON.stringify(held[key] ?? null);
    this.deps.state.save({ stamps, outbox, merged: userId, known });
  }

  private async flush(server: SettingsServer): Promise<boolean> {
    for (;;) {
      const [next] = this.deps.state.load().outbox;
      if (!next) return true;
      await server.push(next);
      const state = this.deps.state.load();
      this.deps.state.save({ ...state, outbox: state.outbox.slice(1) });
    }
  }
}

export function fakeSettingsServer(now: () => number): SettingsServer & {
  readonly rows: Partial<Record<SettingKey, RemoteSetting>>;
  down: boolean;
  readonly log: SettingChange[];
} {
  const rows: Partial<Record<SettingKey, RemoteSetting>> = {};
  const log: SettingChange[] = [];
  const server = {
    rows,
    log,
    down: false,
    async push(change: SettingChange): Promise<PushResult> {
      if (server.down) throw new Error("offline");
      if (change.at > now() + MAX_FUTURE_MS) return "rejected";
      log.push(change);
      const have = rows[change.key];
      if (!have || change.at > have.at)
        rows[change.key] = { value: change.value, at: change.at };
      return "accepted";
    },
    async pull() {
      if (server.down) throw new Error("offline");
      return JSON.parse(JSON.stringify(rows));
    },
  };
  return server;
}
