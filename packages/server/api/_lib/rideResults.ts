import {
  BEST_DURATIONS,
  bestsOfLines,
  type Durability,
  durabilityOf,
  type Effort,
  findEfforts,
  foldRideFile,
  isOutdoorRideId,
  type PowerBest,
  powerBests,
  type RideBests,
  readOutdoorRide,
} from "@turbo/core";

export interface RideSampleRow {
  readonly second: number;
  readonly power: number | null;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly speed: number | null;
  readonly distance?: number | null;
}
export interface RideResult {
  readonly id: string;
  readonly startedAt: number;
  readonly outdoor: boolean;
  readonly hasPower: boolean;
  readonly bests: readonly (number | null)[];
  readonly samples: readonly RideSampleRow[];
  readonly powerBands: Readonly<Record<string, number>>;
  readonly heartRateBands: Readonly<Record<string, number>>;
  readonly drift?: RideDrift;
  readonly lines?: readonly string[];
  readonly complete?: boolean;
  readonly noRecording?: boolean;
}
export interface DriftSample {
  readonly ts: number;
  readonly power: number | null;
  readonly heartRate: number | null;
}
export const DURABILITY_RULE = 2;

export interface RideDrift {
  readonly ftp: number | null;
  readonly samples: readonly DriftSample[];
  readonly efforts?: readonly Effort[];
  readonly effortsFtp?: number;
  readonly durability?: Durability;
  readonly durabilityRule?: number;
}
export interface RideResultStatus {
  readonly ftp?: number | null;
  readonly effortsFtp?: number | null;
  readonly id: string;
  readonly complete: boolean;
  readonly noRecording: boolean;
  readonly hasBests: boolean;
}
export interface RideResultParts {
  readonly samples?: boolean;
  readonly drift?: boolean | "efforts";
  readonly only?: "bests" | "bands" | "durability";
}
export interface RideResultsDb {
  listResults(userId: string, parts?: RideResultParts): Promise<RideResult[]>;
  listStatus?(userId: string): Promise<RideResultStatus[]>;
  getResult?(userId: string, id: string): Promise<RideResult | null>;
  hasResult(userId: string, id: string): Promise<boolean>;
  getLines?(userId: string, id: string): Promise<readonly string[] | null>;
  getAnalysis?(
    userId: string,
    id: string,
  ): Promise<{ analysis: unknown | null; hasPower: boolean } | null>;
  putAnalysis?(userId: string, id: string, analysis: unknown): Promise<void>;
  putResult(userId: string, row: RideResult): Promise<void>;
  removeResult(userId: string, id: string): Promise<void>;
}

const LIGHT: RideResultParts = { samples: false, drift: false };
const BESTS_ONLY: RideResultParts = { ...LIGHT, only: "bests" };
const BANDS_ONLY: RideResultParts = { ...LIGHT, only: "bands" };
const BAND_WATTS = 5;
const BAND_BPM = 5;

const bandsOf = (values: readonly (number | null)[], width: number) => {
  const out: Record<string, number> = {};
  for (const v of values) {
    if (v === null) continue;
    const key = String(Math.floor(v / width) * width);
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
};

export const noPowerResult = (
  id: string,
  startedAt: number,
  outdoor = false,
  lines?: readonly string[],
): RideResult => ({
  ...(lines ? { lines, complete: true } : {}),
  id,
  startedAt,
  outdoor,
  hasPower: false,
  bests: BEST_DURATIONS.map(() => null),
  samples: [],
  powerBands: {},
  heartRateBands: {},
  drift: {
    ftp: null,
    samples: [],
    efforts: [],
    durability: { ftp: null, decoupling: null, threshold: null },
    durabilityRule: DURABILITY_RULE,
  },
});

const effortsAtFtp = (
  samples: readonly DriftSample[],
  ftp: number | null | undefined,
): readonly Effort[] =>
  ftp != null && ftp > 0 ? findEfforts(samples, ftp) : [];

export function resultsOfLines(
  id: string,
  startedAt: number,
  lines: readonly string[],
): RideResult {
  const imported = readOutdoorRide(lines);
  const outdoor = isOutdoorRideId(id) || imported !== null;
  const found = bestsOfLines({ id, startedAt, outdoor }, lines);
  if (!found) return noPowerResult(id, startedAt, outdoor, lines);
  const folded = imported ? null : foldRideFile(lines);
  const samples: RideSampleRow[] = imported
    ? imported.samples.map((s) => ({
        second: Math.round((s.ts - imported.startedAt) / 1000),
        power: s.power,
        heartRate: s.heartRate,
        cadence: s.cadence,
        speed: s.speed,
        distance: s.distance,
      }))
    : (folded?.samples ?? []).map((s) => ({
        second: s.workoutSecond,
        power: s.power,
        heartRate: s.heartRate,
        cadence: s.cadence,
        speed: s.speed,
      }));
  const driftSamples: DriftSample[] = (
    imported ? imported.samples : (folded?.samples ?? [])
  ).map((s) => ({ ts: s.ts, power: s.power, heartRate: s.heartRate }));
  const watts = samples.map((s) => s.power);
  if (!watts.some((w) => w !== null))
    return noPowerResult(id, startedAt, outdoor, lines);
  return {
    lines,
    complete: true,
    id,
    startedAt,
    outdoor: found.outdoor,
    hasPower: true,
    bests: found.bests,
    samples,
    powerBands: bandsOf(watts, BAND_WATTS),
    heartRateBands: bandsOf(
      samples.map((s) => s.heartRate),
      BAND_BPM,
    ),
    drift: {
      ftp: folded?.ftp ?? null,
      samples: driftSamples,
      efforts: effortsAtFtp(driftSamples, folded?.ftp),
      durability: durabilityOf(driftSamples, folded?.ftp),
      durabilityRule: DURABILITY_RULE,
    },
  };
}

export interface AccountBests {
  readonly bests: PowerBest[];
  readonly uncounted: number;
}

export async function accountBests(
  db: RideResultsDb,
  userId: string,
  range: { from?: number; to?: number },
): Promise<AccountBests> {
  const inRange = (await db.listResults(userId, BESTS_ONLY)).filter(
    (r) =>
      (range.from === undefined || r.startedAt >= range.from) &&
      (range.to === undefined || r.startedAt <= range.to),
  );
  const counted: RideBests[] = inRange
    .filter((r) => r.hasPower)
    .map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      bests: r.bests,
      outdoor: r.outdoor,
    }));
  return {
    bests: powerBests(counted, null),
    uncounted: inRange.filter((r) => !r.hasPower).length,
  };
}

export async function accountRideBests(
  db: RideResultsDb,
  userId: string,
): Promise<{ rides: RideBests[] }> {
  return {
    rides: (await db.listResults(userId, BESTS_ONLY)).map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      bests: r.hasPower ? r.bests : r.bests.map(() => null),
      outdoor: r.outdoor,
    })),
  };
}

export interface AccountBandRide {
  readonly id: string;
  readonly startedAt: number;
  readonly hasPower: boolean;
  readonly powerBands: Readonly<Record<string, number>>;
}

export async function accountBands(
  db: RideResultsDb,
  userId: string,
): Promise<{ rides: AccountBandRide[] }> {
  return {
    rides: (await db.listResults(userId, BANDS_ONLY)).map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      hasPower: r.hasPower,
      powerBands: r.powerBands,
    })),
  };
}

export interface AccountDriftRide {
  readonly id: string;
  readonly startedAt: number;
  readonly outdoor: boolean;
  readonly efforts: readonly Effort[];
}

export const withAccountFtp = (
  result: RideResult,
  accountFtp: number,
): RideResult => {
  const drift = result.drift;
  if (!drift || accountFtp <= 0 || (drift.ftp != null && drift.ftp > 0))
    return result;
  return {
    ...result,
    drift: {
      ...drift,
      efforts: findEfforts(drift.samples, accountFtp),
      effortsFtp: accountFtp,
      durability: durabilityOf(drift.samples, accountFtp),
      durabilityRule: DURABILITY_RULE,
    },
  };
};

export const withEfforts = (drift: RideDrift, accountFtp = 0): RideDrift => ({
  ...drift,
  efforts: drift.efforts ?? effortsAtFtp(drift.samples, drift.ftp),
  durability:
    drift.durability &&
    "ftp" in drift.durability &&
    drift.durabilityRule === DURABILITY_RULE
      ? drift.durability
      : durabilityOf(
          drift.samples,
          drift.ftp != null && drift.ftp > 0 ? drift.ftp : accountFtp,
        ),
  durabilityRule: DURABILITY_RULE,
});

const driftEfforts = (
  drift: RideDrift,
  currentFtp: number,
): readonly Effort[] => {
  if (drift.ftp != null && drift.ftp > 0)
    return drift.efforts ?? effortsAtFtp(drift.samples, drift.ftp);
  if (drift.effortsFtp != null && drift.effortsFtp === currentFtp)
    return drift.efforts ?? [];
  return findEfforts(drift.samples, currentFtp);
};

export async function accountDrift(
  db: RideResultsDb,
  userId: string,
  currentFtp: number,
): Promise<{ rides: AccountDriftRide[] }> {
  const all = (
    await db.listResults(userId, { samples: false, drift: "efforts" })
  ).sort((a, b) => b.startedAt - a.startedAt);
  return {
    rides: all.map((r) => {
      const drift = r.drift ?? { ftp: null, samples: [] };
      return {
        id: r.id,
        startedAt: r.startedAt,
        outdoor: r.outdoor,
        efforts: driftEfforts(drift, currentFtp),
      };
    }),
  };
}

export interface AccountDurabilityRide {
  readonly id: string;
  readonly startedAt: number;
  readonly decoupling: number | null;
  readonly threshold: Durability["threshold"];
}

export async function accountDurability(
  db: RideResultsDb,
  userId: string,
): Promise<{ rides: AccountDurabilityRide[] }> {
  const all = await db.listResults(userId, {
    samples: false,
    drift: "efforts",
    only: "durability",
  });
  return {
    rides: all
      .filter(
        (r) =>
          r.drift?.durability &&
          (r.drift.durability.decoupling !== null ||
            r.drift.durability.threshold !== null),
      )
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((r) => ({
        id: r.id,
        startedAt: r.startedAt,
        decoupling: r.drift?.durability?.decoupling ?? null,
        threshold: r.drift?.durability?.threshold ?? null,
      })),
  };
}
