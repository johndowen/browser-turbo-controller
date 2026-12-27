import {
  parseWorkout,
  type RideFacts,
  STARTER_WORKOUTS,
  triesLeft,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import type { RideRecordsDb } from "./rideRecords.js";
import type { SettingsDb } from "./settings.js";

export interface Debrief {
  readonly summary: string;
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

export const memoryRideDebriefDb = (): RideDebriefDb => {
  const rows = new Map<string, StoredDebrief>();
  const leases = new Map<string, number>();
  return {
    async get(userId, rideId) {
      return rows.get(`${userId}\n${rideId}`) ?? null;
    },
    async claim(userId, rideId, attempts, now) {
      const key = `${userId}\n${rideId}`;
      const row = rows.get(key);
      const lease = leases.get(key);
      if (row?.debrief) return false;
      if (lease !== undefined && now - lease < DEBRIEF_LEASE_MS) return false;
      rows.set(key, {
        debrief: null,
        attempts: (row?.attempts ?? attempts) + 1,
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
const numOrNull = (v: unknown) =>
  v === null || (typeof v === "number" && Number.isFinite(v));
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);

const STEP_NULLABLE = [
  "seconds",
  "targetWatts",
  "averageWatts",
  "heldPercent",
  "targetHeartRate",
  "averageHeartRate",
  "secondsOnHeartRateTarget",
] as const;
const isStep = (v: unknown): boolean =>
  isRecord(v) &&
  sameKeys(v, ["step", "skipped", ...STEP_NULLABLE]) &&
  num(v.step) &&
  typeof v.skipped === "boolean" &&
  STEP_NULLABLE.every((k) => numOrNull(v[k]));

export const isRideFacts = (value: unknown): value is RideFacts => {
  if (!isRecord(value)) return false;
  if (
    !sameKeys(value, [
      "durationSeconds",
      "load",
      "plannedLoad",
      "steps",
      "heartRateDriftPercent",
      "newBests",
      "fitness",
      "fatigue",
      "form",
      "weakness",
      "powerZoneSeconds",
      "heartRateZoneSeconds",
      "rideBests",
    ])
  )
    return false;
  const { steps, newBests, weakness, powerZoneSeconds, heartRateZoneSeconds } =
    value;
  const secondsOrNull = (v: unknown, n: number) =>
    v === null || (Array.isArray(v) && v.length === n && v.every(num));
  return (
    secondsOrNull(powerZoneSeconds, 7) &&
    secondsOrNull(heartRateZoneSeconds, 5) &&
    Array.isArray(value.rideBests) &&
    value.rideBests.every(
      (b) =>
        isRecord(b) &&
        sameKeys(b, ["label", "watts"]) &&
        typeof b.label === "string" &&
        num(b.watts),
    ) &&
    ["durationSeconds", "load", "plannedLoad", "heartRateDriftPercent"].every(
      (k) => numOrNull(value[k]),
    ) &&
    ["fitness", "fatigue", "form"].every((k) => numOrNull(value[k])) &&
    Array.isArray(steps) &&
    steps.every(isStep) &&
    Array.isArray(newBests) &&
    newBests.every(
      (b) =>
        isRecord(b) &&
        sameKeys(b, ["label", "watts"]) &&
        typeof b.label === "string" &&
        num(b.watts),
    ) &&
    (weakness === null ||
      (isRecord(weakness) &&
        sameKeys(weakness, ["seconds", "zone"]) &&
        num(weakness.seconds) &&
        typeof weakness.zone === "string"))
  );
};

const MAX_SUMMARY = 600;
const MAX_TAKEAWAY = 300;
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
    if (stored?.debrief)
      return { status: 200, body: { debrief: stored.debrief } };
    const attempts = stored?.attempts ?? 0;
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
    } catch {
      debrief = null;
    }
    await deps.db.finish(userId, rideId, now, debrief);
    return { status: 200, body: { debrief } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
