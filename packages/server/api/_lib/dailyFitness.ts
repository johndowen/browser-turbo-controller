import { FATIGUE_DAYS, FITNESS_DAYS, fitnessSeries } from "@turbo/core";
import type { Auth } from "./auth.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideRecord, RideRecordsDb } from "./rideRecords.js";
import type { SettingRecordsDb } from "./settingRecords.js";
import type { SettingsDb } from "./settings.js";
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
  throughSeq?(userId: string): Promise<number>;
  setThroughSeq?(userId: string, seq: number): Promise<void>;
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
const distanceOf = (r: RideRecord) => {
  const summary = r.summary;
  if (typeof summary !== "object" || summary === null) return 0;
  const d = Object.fromEntries(Object.entries(summary)).distanceMeters;
  return typeof d === "number" ? d : 0;
};

export interface StartingValues {
  readonly fitness: number;
  readonly fatigue: number;
  readonly asOf: string;
}

const asStarting = (v: unknown): StartingValues | null => {
  if (typeof v !== "object" || v === null) return null;
  const o = Object.fromEntries(Object.entries(v));
  const { fitness, fatigue, asOf } = o;
  return typeof fitness === "number" &&
    Number.isFinite(fitness) &&
    typeof fatigue === "number" &&
    Number.isFinite(fatigue) &&
    typeof asOf === "string" &&
    DATE.test(asOf)
    ? { fitness, fatigue, asOf }
    : null;
};

const parseStored = (value: string): StartingValues | null => {
  try {
    return asStarting(JSON.parse(value));
  } catch {
    return null;
  }
};

export async function readStartingForm(
  userId: string,
  stores: { settings?: SettingRecordsDb; legacySettings?: SettingsDb },
): Promise<StartingValues | null> {
  const row = (await stores.settings?.list(userId))?.find(
    (r) => r.key === "startingForm",
  );
  const own = row ? parseStored(row.value) : null;
  if (own) return own;
  const old = (await stores.legacySettings?.allSettings(userId))?.startingForm;
  return old ? asStarting(old.value) : null;
}

export async function recomputeFrom(
  deps: { daily: DailyFitnessDb; rides: RideRecordsDb },
  userId: string,
  day: string,
  now: number,
  form: StartingValues | null = null,
  carry: DailyFitnessRow | null = null,
): Promise<DailyFitnessRow[]> {
  const partial = !!deps.rides.listRange && !form && day > "0000-01-01";
  const listed =
    partial && deps.rides.listRange
      ? await deps.rides.listRange(
          userId,
          Date.parse(`${day}T00:00:00Z`),
          Number.MAX_SAFE_INTEGER,
        )
      : await deps.rides.listRecords(userId);
  const rides = listed.filter((r) => !r.deleted);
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
  if (first === undefined && !form && !partial) {
    await deps.daily.replaceFrom(userId, day, []);
    return [];
  }
  const EPOCH = "0000-01-01";
  let begin = EPOCH;
  let start: { date: string; fitness: number; fatigue: number } | undefined;
  if (form) {
    start = { date: form.asOf, fitness: form.fitness, fatigue: form.fatigue };
  } else {
    const from = day > (first ?? day) ? day : (first ?? day);
    const prev = carry ?? (await deps.daily.before(userId, from));
    start = prev
      ? {
          date: addDay(prev.day, 1),
          fitness: prev.fitness,
          fatigue: prev.fatigue,
        }
      : undefined;
    begin = start?.date ?? from;
    if (first === undefined && !prev) {
      await deps.daily.replaceFrom(userId, day, []);
      return [];
    }
  }
  const last = days[days.length - 1] ?? start?.date ?? day;
  const nowDay = utcDay(now);
  const series = fitnessSeries({
    loads: new Map(
      [...perDay].filter(([d]) => d >= begin).map(([d, t]) => [d, t.load]),
    ),
    start,
    finalDay: [last, nowDay].sort().pop() ?? nowDay,
  });
  const written = series.map((s) => {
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
  });
  await deps.daily.replaceFrom(userId, begin, written);
  return written;
}

export async function fillOnFirstUse(
  deps: { daily: DailyFitnessDb; rides: RideRecordsDb },
  userId: string,
  now: number,
  form: StartingValues | null = null,
): Promise<DailyFitnessRow[] | null> {
  if (form) return recomputeFrom(deps, userId, "0000-01-01", now, form);
  if ((await deps.daily.count(userId)) > 0) {
    const today = utcDay(now);
    const newest = await deps.daily.before(userId, "9999-12-31");
    if (!newest || newest.day >= today) return null;
    return recomputeFrom(
      deps,
      userId,
      addDay(newest.day, 1),
      now,
      null,
      newest,
    );
  }
  return recomputeFrom(deps, userId, "0000-01-01", now);
}

async function storedFromForm(
  daily: DailyFitnessDb,
  userId: string,
  form: StartingValues,
): Promise<boolean> {
  const [row] = await daily.range(userId, form.asOf, form.asOf);
  if (!row) return false;
  const expected = fitnessSeries({
    loads: new Map([[form.asOf, row.load]]),
    start: { date: form.asOf, fitness: form.fitness, fatigue: form.fatigue },
    finalDay: form.asOf,
  }).pop();
  return (
    !!expected &&
    Math.abs(expected.fitness - row.fitness) < 1e-9 &&
    Math.abs(expected.fatigue - row.fatigue) < 1e-9
  );
}

const newestSeqOf = async (rides: RideRecordsDb, userId: string) =>
  rides.lastSeq
    ? rides.lastSeq(userId)
    : (await rides.listRecords(userId)).reduce(
        (m, r) => Math.max(m, r.seq ?? 0),
        0,
      );

const refused = { status: 401, body: { error: "Sign in required." } };

const min = (a: string, b: string) => (a < b ? a : b);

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
    settings?: SettingRecordsDb;
    legacySettings?: SettingsDb;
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
  const savedForm = await readStartingForm(identity.userId, deps);
  let form = savedForm;
  if (
    savedForm &&
    (await storedFromForm(deps.daily, identity.userId, savedForm))
  )
    form = null;
  const { daily } = deps;
  const target =
    daily.throughSeq && daily.setThroughSeq
      ? await newestSeqOf(deps.rides, identity.userId)
      : 0;
  if (daily.throughSeq && !form && target > 0) {
    const mark = await daily.throughSeq(identity.userId);
    if (mark < target) {
      const changed = deps.rides.listChanged
        ? await deps.rides.listChanged(identity.userId, mark, [])
        : (await deps.rides.listRecords(identity.userId)).filter(
            (r) => (r.seq ?? 0) > mark,
          );
      const earliest = changed.reduce(
        (m, r) => Math.min(m, r.startedAt),
        Number.MAX_SAFE_INTEGER,
      );
      if (changed.length > 0)
        await recomputeFrom(
          deps,
          identity.userId,
          utcDay(earliest),
          request.now,
        );
      await daily.setThroughSeq?.(identity.userId, target);
    }
  }
  const written = await fillOnFirstUse(
    deps,
    identity.userId,
    request.now,
    form,
  );
  if (
    form &&
    target > 0 &&
    daily.throughSeq &&
    daily.setThroughSeq &&
    (await daily.throughSeq(identity.userId)) < target
  )
    await daily.setThroughSeq(identity.userId, target);
  let rows: readonly DailyFitnessRow[];
  if (written) {
    const fresh = written.filter((r) => r.day >= from && r.day <= to);
    const firstFresh = written[0]?.day;
    const older =
      firstFresh !== undefined && from < firstFresh
        ? await deps.daily.range(
            identity.userId,
            from,
            min(addDay(firstFresh, -1), to),
          )
        : [];
    rows = [...older, ...fresh];
  } else rows = await deps.daily.range(identity.userId, from, to);
  const projected = deps.plans
    ? await projectThisWeek(
        deps.daily,
        identity.userId,
        await deps.plans.list(identity.userId),
        request.now,
      )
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
  const rows = await daily.range(userId, monday, today);
  const last = rows[rows.length - 1] ?? (await daily.before(userId, monday));
  if (!last) return null;
  const loads = new Map<string, number>([[last.day, last.load]]);
  let riddenLoad = 0;
  let plannedLoad = 0;
  for (const r of rows) riddenLoad += r.load;
  const rodeToday = (day: string) => (loads.get(day) ?? 0) > 0;
  for (const p of plans) {
    if (p.date < today || p.date > sunday || rodeToday(p.date)) continue;
    const load = p.load ?? 0;
    loads.set(p.date, (loads.get(p.date) ?? 0) + load);
    plannedLoad += load;
  }
  const keepFitness = Math.exp(-1 / FITNESS_DAYS);
  const keepFatigue = Math.exp(-1 / FATIGUE_DAYS);
  let fitness = last.fitness;
  let fatigue = last.fatigue;
  const stepDay = (day: string, decay: boolean) => {
    const load = day === last.day && last.load > 0 ? 0 : (loads.get(day) ?? 0);
    fitness =
      (decay ? fitness * keepFitness : fitness) + load * (1 - keepFitness);
    fatigue =
      (decay ? fatigue * keepFatigue : fatigue) + load * (1 - keepFatigue);
  };
  if (last.day === today) stepDay(today, false);
  for (let day = addDay(last.day, 1); day <= sunday; day = addDay(day, 1))
    stepDay(day, true);
  return {
    weekStart: monday,
    plannedLoad,
    riddenLoad,
    day: sunday,
    fitness,
    fatigue,
    form: fitness - fatigue,
  };
}
