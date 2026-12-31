import {
  type SeasonPhase,
  seasonPhase,
  seasonPlanFrom,
  zoneOf,
} from "@turbo/core";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideResultsDb } from "./rideResults.js";
import type { SettingsDb } from "./settings.js";

const DAY = 86_400_000;
const WEEKS = 12;
const NO_FTP = "Set an FTP in btc first: zones are worked out from it.";
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (d: string) => Date.parse(`${d}T00:00:00.000Z`);
const addDay = (d: string, n: number) => utcDay(dayMs(d) + n * DAY);
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

interface Target {
  zones1to2: number;
  zone3: number;
  zones4to7: number;
}
const TARGETS: Record<SeasonPhase, Target> = {
  base: { zones1to2: 80, zone3: 12, zones4to7: 8 },
  build: { zones1to2: 75, zone3: 10, zones4to7: 15 },
  peak: { zones1to2: 70, zone3: 10, zones4to7: 20 },
  "race season": { zones1to2: 70, zone3: 10, zones4to7: 20 },
  hold: { zones1to2: 80, zone3: 10, zones4to7: 10 },
};

interface Lap {
  kind?: string;
  skipped?: boolean;
  sampleCount?: number;
  averagePower?: number | null;
  averageTarget?: number | null;
  averageHeartRate?: number | null;
}
interface Analysis {
  planned?: { durationSeconds?: number } | null;
  gaps?: { seconds?: number }[];
  laps?: Lap[];
}

const num = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const isAnalysis = (v: unknown): v is Analysis =>
  typeof v === "object" && v !== null;

const weighted = (laps: Lap[], pick: (l: Lap) => number | null | undefined) => {
  let sum = 0;
  let weight = 0;
  for (const l of laps) {
    const v = pick(l);
    if (!num(v)) continue;
    const w = l.sampleCount ?? 0;
    sum += v * w;
    weight += w;
  }
  return weight > 0 ? sum / weight : null;
};

const hardWorkOf = (
  id: string,
  day: string,
  analysis: Analysis,
  ftp: number,
) => {
  const steps = (analysis.laps ?? []).filter(
    (l) =>
      l.kind === "step" &&
      num(l.averageTarget) &&
      (l.averageTarget / ftp) * 100 >= 76,
  );
  const done = steps.filter((l) => !l.skipped);
  const power = weighted(done, (l) => l.averagePower);
  const target = weighted(done, (l) => l.averageTarget);
  const powerOfTarget =
    power !== null && target !== null && target > 0
      ? Math.round((power / target) * 100)
      : null;
  const heart = weighted(done, (l) => l.averageHeartRate);
  const gaps = analysis.gaps ?? [];
  const ridden = (analysis.laps ?? []).reduce(
    (s, l) => s + (l.sampleCount ?? 0),
    0,
  );
  const stopped = gaps.reduce((s, g) => s + (g.seconds ?? 0), 0);
  const planned = analysis.planned?.durationSeconds;
  return {
    id,
    day,
    hardSteps: done.length,
    powerOfTarget,
    heartRate: heart === null ? null : Math.round(heart),
    fellShort: powerOfTarget !== null && powerOfTarget < 95,
    stepsSkipped: steps.length - done.length,
    stops: gaps.length,
    endedEarly: num(planned) && planned > 0 && ridden + stopped < planned * 0.8,
  };
};

export const balanceTools = (
  results: Pick<RideResultsDb, "listResults" | "getAnalysis">,
  daily: Pick<DailyFitnessDb, "range">,
  settings: Pick<SettingsDb, "allSettings">,
  plans: Pick<PlanRecordsDb, "list">,
  now: () => number,
): McpTool[] => [
  {
    name: "get_training_balance",
    description:
      "The signed-in Rider's training balance at their FTP today: for each hard indoor Ride of the last 12 weeks, the hard steps' power against target (under 95% falls short) with their average heart rate, steps skipped, stops and whether it ended early; load of the last 7 days against the weekly average of the 4 weeks before; the share of riding time in Zones 1 to 2, Zone 3 and Zones 4 to 7 over the last 4 weeks beside the target share for today's phase; Rides a week and planned Workouts done against planned over the last 4 weeks; and how many weeks of Rides this covers. Power against target alone never shows a Ride went well: the trainer holds the target in ERG mode, so read the heart rate beside it.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(identity) {
      const all = await settings.allSettings(identity.userId);
      const ftp = all.ftp?.value;
      if (typeof ftp !== "number" || !Number.isFinite(ftp) || ftp <= 0)
        return { ok: false, message: NO_FTP };
      const today = utcDay(now());
      const from84 = addDay(today, 1 - WEEKS * 7);
      const from28 = addDay(today, -27);
      const endMs = dayMs(today) + DAY;
      const listed = await results.listResults(identity.userId, {
        samples: false,
        drift: false,
        only: "bands",
      });
      const rides = listed
        .filter((r) => r.startedAt >= dayMs(from84) && r.startedAt < endMs)
        .sort((a, b) => a.startedAt - b.startedAt)
        .map((r) => {
          let z3 = 0;
          let z5 = 0;
          const secs = { low: 0, mid: 0, high: 0 };
          if (r.hasPower)
            for (const [watts, s] of Object.entries(r.powerBands)) {
              const z = zoneOf((Number(watts) / ftp) * 100);
              if (z >= 2) z3 += s;
              if (z >= 4) z5 += s;
              if (z <= 1) secs.low += s;
              else if (z === 2) secs.mid += s;
              else secs.high += s;
            }
          return {
            id: r.id,
            day: utcDay(r.startedAt),
            outdoor: r.outdoor,
            hasPower: r.hasPower,
            hard: r.hasPower && (z3 >= 1200 || z5 >= 480),
            secs,
          };
        });

      const hardWork: ReturnType<typeof hardWorkOf>[] = [];
      let hardWorkNotAnalysed = 0;
      for (const r of rides) {
        if (!r.hard || r.outdoor) continue;
        const found = await results.getAnalysis?.(identity.userId, r.id);
        const analysis = isAnalysis(found?.analysis) ? found.analysis : null;
        if (!analysis) hardWorkNotAnalysed += 1;
        else hardWork.push(hardWorkOf(r.id, r.day, analysis, ftp));
      }

      const rows = await daily.range(
        identity.userId,
        addDay(today, -34),
        today,
      );
      const loadBetween = (a: string, b: string) =>
        rows
          .filter((r) => r.day >= a && r.day <= b)
          .reduce((s, r) => s + r.load, 0);
      const last7 = loadBetween(addDay(today, -6), today);
      const before = loadBetween(addDay(today, -34), addDay(today, -7)) / 4;

      const recent = rides.filter((r) => r.day >= from28 && r.hasPower);
      const sum = (k: "low" | "mid" | "high") =>
        recent.reduce((s, r) => s + r.secs[k], 0);
      const low = sum("low");
      const mid = sum("mid");
      const high = sum("high");
      const total = low + mid + high;
      const plan = seasonPlanFrom(all.seasonPlan?.value);
      const phase = plan ? seasonPhase(plan, today).phase : null;

      const planned = (await plans.list(identity.userId)).filter(
        (p) => p.date >= from28 && p.date < today,
      );
      const rideDays = new Set(rides.map((r) => r.day));
      const first = rides[0];

      return {
        ok: true,
        value: {
          today,
          hardWork,
          hardWorkNotAnalysed,
          load: {
            last7Days: Math.round(last7),
            weeklyAverageBefore: Math.round(before),
            ratio: before > 0 ? Math.round((last7 / before) * 100) / 100 : null,
          },
          zoneShare: {
            from: from28,
            phase,
            percent: {
              zones1to2: pct(low, total),
              zone3: pct(mid, total),
              zones4to7: pct(high, total),
            },
            target: phase ? TARGETS[phase] : null,
          },
          turningUp: {
            ridesPerWeek:
              Math.round(
                (rides.filter((r) => r.day >= from28).length / 4) * 10,
              ) / 10,
            planned: planned.length,
            plannedDone: planned.filter((p) => rideDays.has(p.date)).length,
          },
          weeksCovered: first
            ? Math.min(
                WEEKS,
                Math.max(
                  1,
                  Math.ceil((dayMs(today) - dayMs(first.day)) / DAY / 7),
                ),
              )
            : 0,
        },
      };
    },
  },
];
