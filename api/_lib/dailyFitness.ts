import { fitnessSeries } from "../../packages/core/src/fitness.js";
import type { Auth } from "./auth.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideRecord, RideRecordsDb } from "./rideRecords.js";
import type { Reply } from "./workouts.js";

export interface DailyFitnessRow {
  readonly day: string;
  readonly load: number;
  readonly rideCount: number;
  readonly durationSeconds: number;
  readonly distanceMeters: number;
  readonly fitness: number;
  readonly fatigue: number;
  readonly form: number;
}
export interface DailyFitnessDb {
  range(userId: string, from: string, to: string): Promise<DailyFitnessRow[]>;
  before(userId: string, day: string): Promise<DailyFitnessRow | null>;
  count(userId: string): Promise<number>;
  replaceFrom(
    userId: string,
    day: string,
    rows: readonly DailyFitnessRow[],
  ): Promise<void>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDay = (day: string, n: number) =>
  utcDay(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
export const mondayOf = (day: string) => {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDay(day, -((dow + 6) % 7));
};
const KEEP_FITNESS = Math.exp(-1 / 42);
const KEEP_FATIGUE = Math.exp(-1 / 7);
const distanceOf = (r: RideRecord) => {
  const summary = r.summary;
  if (typeof summary !== "object" || summary === null) return 0;
  const d = Object.fromEntries(Object.entries(summary)).distanceMeters;
  return typeof d === "number" ? d : 0;
};

export async function recomputeFrom(
  deps: { daily: DailyFitnessDb; rides: RideRecordsDb },
  userId: string,
  day: string,
  now: number,
): Promise<void> {
  const rides = (await deps.rides.listRecords(userId)).filter(
    (r) => !r.deleted,
  );
  const perDay = new Map<
    string,
    { load: number; count: number; time: number; distance: number }
  >();
  for (const r of rides) {
    const d = utcDay(r.startedAt);
    const t = perDay.get(d) ?? { load: 0, count: 0, time: 0, distance: 0 };
    perDay.set(d, {
      load: t.load + (r.load ?? 0),
      count: t.count + 1,
      time: t.time + r.durationSeconds,
      distance: t.distance + distanceOf(r),
    });
  }
  const days = [...perDay.keys()].sort();
  const first = days[0];
  if (first === undefined) {
    await deps.daily.replaceFrom(userId, day, []);
    return;
  }
  const from = day > first ? day : first;
  const prev = await deps.daily.before(userId, from);
  const start = prev
    ? {
        date: addDay(prev.day, 1),
        fitness: prev.fitness * KEEP_FITNESS + prev.load * (1 - KEEP_FITNESS),
        fatigue: prev.fatigue * KEEP_FATIGUE + prev.load * (1 - KEEP_FATIGUE),
      }
    : undefined;
  const begin = start?.date ?? from;
  const last = days[days.length - 1] ?? first;
  const nowDay = utcDay(now);
  const series = fitnessSeries({
    loads: new Map(
      [...perDay].filter(([d]) => d >= begin).map(([d, t]) => [d, t.load]),
    ),
    start,
    finalDay: [last, nowDay].sort().pop() ?? nowDay,
  });
  await deps.daily.replaceFrom(
    userId,
    begin,
    series.map((s) => {
      const t = perDay.get(s.date);
      return {
        day: s.date,
        load: s.load,
        rideCount: t?.count ?? 0,
        durationSeconds: t?.time ?? 0,
        distanceMeters: t?.distance ?? 0,
        fitness: s.fitness,
        fatigue: s.fatigue,
        form: s.form,
      };
    }),
  );
}

export async function fillOnFirstUse(
  deps: { daily: DailyFitnessDb; rides: RideRecordsDb },
  userId: string,
  now: number,
): Promise<void> {
  if ((await deps.daily.count(userId)) > 0) return;
  await recomputeFrom(deps, userId, "0000-01-01", now);
}

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handleFitness(
  request: {
    method: string;
    authorization: string | undefined;
    query: { from?: string; to?: string };
    now: number;
  },
  deps: {
    auth: Auth;
    daily: DailyFitnessDb;
    rides: RideRecordsDb;
    plans?: PlanRecordsDb;
  },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  if (request.method !== "GET")
    return { status: 405, body: { error: "Not allowed." } };
  const from = request.query.from ?? "0000-01-01";
  const to = request.query.to ?? "9999-12-31";
  if (!DATE.test(from) || !DATE.test(to))
    return { status: 400, body: { error: "Bad date range." } };
  await fillOnFirstUse(deps, identity.userId, request.now);
  const rows = await deps.daily.range(identity.userId, from, to);
  const planRows = deps.plans ? await deps.plans.list(identity.userId) : [];
  const projected = deps.plans
    ? await projectThisWeek(deps.daily, identity.userId, planRows, request.now)
    : null;
  return {
    status: 200,
    body: {
      ...(projected ? { projected } : {}),
      days: rows.map((r) => ({
        date: r.day,
        load: r.load,
        fitness: r.fitness,
        fatigue: r.fatigue,
        form: r.form,
      })),
    },
  };
}

export function weekTotals(rows: readonly DailyFitnessRow[]) {
  const weeks = new Map<
    string,
    {
      weekStart: string;
      rideCount: number;
      durationSeconds: number;
      distanceMeters: number;
      load: number;
    }
  >();
  for (const r of rows) {
    const weekStart = mondayOf(r.day);
    const w = weeks.get(weekStart) ?? {
      weekStart,
      rideCount: 0,
      durationSeconds: 0,
      distanceMeters: 0,
      load: 0,
    };
    weeks.set(weekStart, {
      weekStart,
      rideCount: w.rideCount + r.rideCount,
      durationSeconds: w.durationSeconds + r.durationSeconds,
      distanceMeters: w.distanceMeters + r.distanceMeters,
      load: w.load + r.load,
    });
  }
  return [...weeks.values()];
}

export interface ProjectedWeek {
  readonly weekStart: string;
  readonly plannedLoad: number;
  readonly riddenLoad: number;
  readonly day: string;
  readonly fitness: number;
  readonly fatigue: number;
  readonly form: number;
}

export async function projectThisWeek(
  daily: DailyFitnessDb,
  userId: string,
  plans: readonly { date: string; load: number | null }[],
  now: number,
): Promise<ProjectedWeek | null> {
  const today = utcDay(now);
  const monday = mondayOf(today);
  const sunday = addDay(monday, 6);
  const rows = await daily.range(userId, "0000-01-01", today);
  const last = rows[rows.length - 1];
  if (!last) return null;
  const loads = new Map<string, number>();
  let riddenLoad = 0;
  let plannedLoad = 0;
  for (const r of rows) {
    if (r.day >= last.day) loads.set(r.day, r.load);
    if (r.day >= monday) riddenLoad += r.load;
  }
  const rodeToday = (day: string) => (loads.get(day) ?? 0) > 0;
  for (const p of plans) {
    if (p.date < today || p.date > sunday || rodeToday(p.date)) continue;
    const load = p.load ?? 0;
    loads.set(p.date, (loads.get(p.date) ?? 0) + load);
    plannedLoad += load;
  }
  const series = fitnessSeries({
    loads,
    start: { date: last.day, fitness: last.fitness, fatigue: last.fatigue },
    finalDay: sunday,
  });
  const end = series.find((d) => d.date === sunday);
  if (!end) return null;
  return {
    weekStart: monday,
    plannedLoad,
    riddenLoad,
    day: sunday,
    fitness: end.fitness,
    fatigue: end.fatigue,
    form: end.form,
  };
}
