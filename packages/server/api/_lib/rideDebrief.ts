import {
  BEST_DURATIONS,
  FITNESS_AREAS,
  parseWorkout,
  type RideFacts,
  STARTER_WORKOUTS,
  triesLeft,
  ZONES,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import {
  type DebriefCheck,
  DebriefFailure,
  type DebriefFailureReason,
} from "./debriefCheck.js";
import type { RideRecordsDb } from "./rideRecords.js";
import type { SettingsDb } from "./settings.js";

export { DebriefFailure };

const logDebriefFailed = (debriefFailed: {
  reason: DebriefFailureReason;
  check?: DebriefCheck;
}) => console.log(JSON.stringify({ debriefFailed }));

export interface Debrief {
  readonly summary: string;
  readonly bests?: string;
  readonly built?: string;
  readonly takeaway: string;
  readonly suggestedWorkoutIds?: readonly string[];
  readonly newWorkoutText?: string;
}
export const isDebrief = (v: unknown): v is Debrief =>
  typeof v === "object" &&
  v !== null &&
  "summary" in v &&
  typeof v.summary === "string" &&
  "takeaway" in v &&
  typeof v.takeaway === "string";
export const isFourPart = (d: Debrief): boolean =>
  d.bests !== undefined && d.built !== undefined;
export interface StoredDebrief {
  debrief: Debrief | null;
  attempts: number;
}
export interface RideDebriefDb {
  get(userId: string, rideId: string): Promise<StoredDebrief | null>;
  claim(
    userId: string,
    rideId: string,
    attempts: number,
    now: number,
  ): Promise<boolean>;
  finish(
    userId: string,
    rideId: string,
    claimedAt: number,
    debrief: Debrief | null,
  ): Promise<void>;
}

export const DEBRIEF_LEASE_MS = 30_000;

export const memoryRideDebriefDb = (
  seed: Readonly<Record<string, StoredDebrief>> = {},
): RideDebriefDb => {
  const rows = new Map<string, StoredDebrief>(Object.entries(seed));
  const leases = new Map<string, number>();
  return {
    async get(userId, rideId) {
      return rows.get(`${userId}\n${rideId}`) ?? null;
    },
    async claim(userId, rideId, attempts, now) {
      const key = `${userId}\n${rideId}`;
      const row = rows.get(key);
      const lease = leases.get(key);
      if (row?.debrief && isFourPart(row.debrief)) return false;
      if (lease !== undefined && now - lease < DEBRIEF_LEASE_MS) return false;
      rows.set(key, {
        debrief: null,
        attempts: (row?.debrief ? attempts : (row?.attempts ?? attempts)) + 1,
      });
      leases.set(key, now);
      return true;
    },
    async finish(userId, rideId, claimedAt, debrief) {
      const key = `${userId}\n${rideId}`;
      if (leases.get(key) !== claimedAt) return;
      const row = rows.get(key);
      if (row) rows.set(key, { debrief, attempts: row.attempts });
      leases.delete(key);
    },
  };
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const sameKeys = (o: Record<string, unknown>, keys: readonly string[]) => {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => own.includes(k));
};
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);

const STEP_NUMBERS = [
  "seconds",
  "targetWatts",
  "averageWatts",
  "heldPercent",
  "targetHeartRate",
  "averageHeartRate",
  "secondsOnHeartRateTarget",
] as const;
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).every((k) => keys.includes(k));
const isStep = (v: unknown): boolean =>
  isRecord(v) &&
  onlyKeys(v, ["step", "skipped", ...STEP_NUMBERS]) &&
  num(v.step) &&
  typeof v.skipped === "boolean" &&
  STEP_NUMBERS.every((k) => v[k] === undefined || num(v[k]));

const isZoneList = (v: unknown, n: number): boolean =>
  Array.isArray(v) &&
  v.length <= n &&
  v.every(
    (z) =>
      isRecord(z) &&
      sameKeys(z, ["zone", "name", "seconds", "percent"]) &&
      typeof z.zone === "string" &&
      ZONES.slice(0, n).some((k) => k.id === z.zone && k.name === z.name) &&
      num(z.seconds) &&
      num(z.percent),
  );

const NUMBER_FACTS = [
  "rideTimeSeconds",
  "averagePowerWatts",
  "averageHeartRateBpm",
  "averageCadenceRpm",
  "heartRateDriftPercent",
  "load",
  "plannedLoad",
  "fitness",
  "fatigue",
  "form",
] as const;
const FACT_KEYS = [
  ...NUMBER_FACTS,
  "powerZones",
  "heartRateZones",
  "bests",
  "rideType",
  "built",
  "zone2Watts",
  "steps",
  "weakness",
  "lastFourWeeks",
  "fourWeeksBefore",
  "enduranceBase",
];
const RIDE_TYPES: readonly string[] = [
  "easy riding with repeated hard efforts",
  "hard efforts",
  "threshold",
  "tempo",
  "endurance",
  "recovery",
  "mixed",
];

const isTotals = (v: unknown): boolean =>
  isRecord(v) &&
  onlyKeys(v, ["rides", "hours", "enduranceHours"]) &&
  num(v.rides) &&
  num(v.hours) &&
  (v.enduranceHours === undefined || num(v.enduranceHours));

export const isRideFacts = (value: unknown): value is RideFacts => {
  if (!isRecord(value)) return false;
  if (!onlyKeys(value, FACT_KEYS)) return false;
  if (Object.values(value).some((v) => v === null || v === undefined))
    return false;
  const { powerZones, heartRateZones, bests, rideType, built, zone2Watts } =
    value;
  const { steps, weakness } = value;
  const { lastFourWeeks, fourWeeksBefore, enduranceBase } = value;
  return (
    (lastFourWeeks === undefined || isTotals(lastFourWeeks)) &&
    (fourWeeksBefore === undefined || isTotals(fourWeeksBefore)) &&
    (enduranceBase === undefined ||
      enduranceBase === "growing" ||
      enduranceBase === "falling" ||
      enduranceBase === "steady") &&
    NUMBER_FACTS.every((k) => value[k] === undefined || num(value[k])) &&
    (powerZones === undefined || isZoneList(powerZones, 7)) &&
    (heartRateZones === undefined || isZoneList(heartRateZones, 5)) &&
    (bests === undefined ||
      (Array.isArray(bests) &&
        bests.every(
          (b) =>
            isRecord(b) &&
            onlyKeys(b, ["duration", "watts", "newBest", "cadenceRpm"]) &&
            sameKeys(b, [
              "duration",
              "watts",
              "newBest",
              ...(b.cadenceRpm === undefined ? [] : ["cadenceRpm"]),
            ]) &&
            (b.cadenceRpm === undefined || num(b.cadenceRpm)) &&
            BEST_DURATIONS.some((d) => d.label === b.duration) &&
            num(b.watts) &&
            typeof b.newBest === "boolean",
        ))) &&
    (rideType === undefined ||
      (typeof rideType === "string" && RIDE_TYPES.includes(rideType))) &&
    (built === undefined ||
      (Array.isArray(built) &&
        built.every(
          (b) => typeof b === "string" && FITNESS_AREAS.some((a) => a === b),
        ))) &&
    (zone2Watts === undefined ||
      (isRecord(zone2Watts) &&
        sameKeys(zone2Watts, ["from", "to"]) &&
        num(zone2Watts.from) &&
        num(zone2Watts.to))) &&
    (steps === undefined || (Array.isArray(steps) && steps.every(isStep))) &&
    (weakness === undefined ||
      (isRecord(weakness) &&
        sameKeys(weakness, ["seconds", "zone"]) &&
        num(weakness.seconds) &&
        typeof weakness.zone === "string"))
  );
};

const MAX_SUMMARY = 600;
const MAX_TAKEAWAY = 300;
const MAX_PART = 300;
export const keepValidDebrief = (
  answer: unknown,
  knownIds: ReadonlySet<string>,
): Debrief | null => {
  if (!isDebrief(answer)) return null;
  const summary = answer.summary.trim();
  const takeaway = answer.takeaway.trim();
  if (
    !summary ||
    !takeaway ||
    summary.length > MAX_SUMMARY ||
    takeaway.length > MAX_TAKEAWAY
  )
    return null;
  const extra = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);
  const bests = extra(answer.bests);
  const built = extra(answer.built);
  if ((bests?.length ?? 0) > MAX_PART || (built?.length ?? 0) > MAX_PART)
    return null;
  const starter = new Set(STARTER_WORKOUTS.map((w) => w.id));
  const suggested = Array.isArray(answer.suggestedWorkoutIds)
    ? answer.suggestedWorkoutIds.filter(
        (id): id is string =>
          typeof id === "string" && (starter.has(id) || knownIds.has(id)),
      )
    : null;
  const text = answer.newWorkoutText;
  const rideable =
    typeof text === "string" && text.trim() !== "" && parseWorkout(text).ok;
  return {
    summary,
    ...(bests ? { bests } : {}),
    ...(built ? { built } : {}),
    takeaway,
    ...(suggested ? { suggestedWorkoutIds: suggested } : {}),
    ...(rideable ? { newWorkoutText: text } : {}),
  };
};

interface Reply {
  readonly status: number;
  readonly body: unknown;
}

export async function handleRideDebrief(
  req: {
    method: string;
    authorization: string | undefined;
    body: unknown;
    now?: number;
  },
  deps: {
    auth: Auth;
    rides: Pick<RideRecordsDb, "getRecord">;
    settings: Pick<SettingsDb, "allSettings">;
    db: RideDebriefDb;
    workouts?: { list(userId: string): Promise<readonly { id: string }[]> };
    write?: (facts: RideFacts) => Promise<unknown>;
  },
): Promise<Reply> {
  if (req.method !== "POST")
    return { status: 405, body: { error: "Use POST." } };
  const token = /^Bearer (.+)$/.exec(req.authorization ?? "")?.[1];
  const identity = token ? await deps.auth.verify(token) : null;
  if (!identity) return { status: 401, body: { error: "Sign in required." } };
  const { body } = req;
  if (
    !isRecord(body) ||
    typeof body.rideId !== "string" ||
    !isRideFacts(body.facts)
  )
    return { status: 400, body: { error: "Bad ride facts." } };
  const { rideId, facts } = body;
  const userId = identity.userId;
  try {
    const settings = await deps.settings.allSettings(userId);
    if (settings.rideDebrief?.value !== true)
      return { status: 403, body: { error: "After-Ride debrief is off." } };
    const record = await deps.rides.getRecord(userId, rideId);
    if (!record || record.deleted)
      return { status: 404, body: { error: "No such Ride." } };
    const stored = await deps.db.get(userId, rideId);
    if (stored?.debrief && isFourPart(stored.debrief))
      return { status: 200, body: { debrief: stored.debrief } };
    const attempts = stored?.debrief ? 0 : (stored?.attempts ?? 0);
    if (!triesLeft(attempts)) return { status: 200, body: { debrief: null } };
    if (!deps.write)
      return { status: 503, body: { error: "The debrief is unavailable." } };
    const now = req.now ?? Date.now();
    if (!(await deps.db.claim(userId, rideId, attempts, now)))
      return {
        status: 409,
        body: { error: "The debrief is being written." },
      };
    let debrief: Debrief | null = null;
    try {
      const known = new Set(
        ((await deps.workouts?.list(userId)) ?? []).map((w) => w.id),
      );
      debrief = keepValidDebrief(await deps.write(facts), known);
      if (!debrief) logDebriefFailed({ reason: "refused", check: "shape" });
    } catch (error) {
      debrief = null;
      logDebriefFailed(
        error instanceof DebriefFailure
          ? {
              reason: error.reason,
              ...(error.check ? { check: error.check } : {}),
            }
          : { reason: "error" },
      );
    }
    await deps.db.finish(userId, rideId, now, debrief);
    return { status: 200, body: { debrief } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
