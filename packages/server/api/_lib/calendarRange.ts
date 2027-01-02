import type { Auth } from "./auth.js";
import {
  type DailyFitnessDb,
  fillOnFirstUse,
  mondayOf,
  projectThisWeek,
  weekTotals,
} from "./dailyFitness.js";
import type { PlanRecordRow, PlanRecordsDb } from "./planRecords.js";
import type { RideRecord, RideRecordsDb } from "./rideRecords.js";
import type { Reply } from "./workouts.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const refused = { status: 401, body: { error: "Sign in required." } };

const dayOf = (ms: number, tzMinutes: number) =>
  new Date(ms - tzMinutes * 60_000).toISOString().slice(0, 10);

export function fulfilments(
  plans: readonly PlanRecordRow[],
  rides: readonly RideRecord[],
  tzMinutes: number,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const plan of plans) {
    const same = rides
      .filter((r) => dayOf(r.startedAt, tzMinutes) === plan.date)
      .sort((a, b) => a.startedAt - b.startedAt);
    const pick = same.find((r) => r.name === plan.name) ?? same[0];
    if (pick) out.set(plan.date, pick.id);
  }
  return out;
}

export async function handleCalendarRange(
  request: {
    method: string;
    authorization: string | undefined;
    query: { from?: string; to?: string; tz?: string };
    now?: number;
  },
  deps: {
    auth: Auth;
    rides: RideRecordsDb;
    plans: PlanRecordsDb;
    daily?: DailyFitnessDb;
  },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  if (request.method !== "GET")
    return { status: 405, body: { error: "Not allowed." } };
  const { from, to } = request.query;
  const tz = Number(request.query.tz ?? 0);
  if (
    !from ||
    !to ||
    !DATE.test(from) ||
    !DATE.test(to) ||
    !Number.isFinite(tz)
  )
    return { status: 400, body: { error: "Bad date range." } };
  const [records, planRows] = await Promise.all([
    deps.rides.listRange
      ? deps.rides.listRange(
          identity.userId,
          Date.parse(`${from}T00:00:00Z`) + tz * 60_000,
          Date.parse(`${to}T00:00:00Z`) + 86_400_000 + tz * 60_000,
        )
      : deps.rides.listRecords(identity.userId),
    deps.plans.list(identity.userId),
  ]);
  const rides = records.filter((r) => {
    const day = dayOf(r.startedAt, tz);
    return !r.deleted && day >= from && day <= to;
  });
  const now = request.now ?? Date.now();
  const plans = planRows.filter((p) => p.date >= from && p.date <= to);
  const matched = fulfilments(plans, rides, tz);
  if (deps.daily)
    await fillOnFirstUse(
      { daily: deps.daily, rides: deps.rides },
      identity.userId,
      now,
    );
  const stored = deps.daily
    ? await deps.daily.range(identity.userId, mondayOf(from), to)
    : null;
  const weeks = stored
    ? weekTotals(stored).map((w) => {
        let plannedLoad = 0;
        for (const p of planRows)
          if (mondayOf(p.date) === w.weekStart) plannedLoad += p.load ?? 0;
        return { ...w, plannedLoad, riddenLoad: w.load };
      })
    : undefined;
  const current = deps.daily
    ? await projectThisWeek(deps.daily, identity.userId, planRows, now)
    : null;
  const shownWeeks =
    weeks && current
      ? weeks.map((w) =>
          w.weekStart === current.weekStart
            ? {
                ...w,
                load: current.riddenLoad + current.plannedLoad,
                plannedLoad: current.plannedLoad,
                riddenLoad: current.riddenLoad,
                projected: {
                  fitness: current.fitness,
                  fatigue: current.fatigue,
                  form: current.form,
                },
              }
            : w,
        )
      : weeks;
  return {
    status: 200,
    body: {
      ...(shownWeeks ? { weeks: shownWeeks } : {}),
      rides: rides.map((r) => ({
        id: r.id,
        startedAt: r.startedAt,
        durationSeconds: r.durationSeconds,
        load: r.load,
        name: r.name,
        summary: r.summary ?? null,
      })),
      plans: plans.map((p) => ({
        date: p.date,
        name: p.name,
        text: p.text,
        load: p.load,
        createdWith: p.createdWith ?? null,
        planName: p.planName ?? null,
        fulfilledBy: matched.get(p.date) ?? null,
        sent: p.sent ?? null,
      })),
    },
  };
}
