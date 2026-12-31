import { type SeasonPlan, seasonPlanFrom } from "@turbo/core";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import { balanceTools } from "./mcpBalance.js";
import { evidenceTools } from "./mcpEvidence.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideResultsDb } from "./rideResults.js";
import type { SettingsDb } from "./settings.js";

const DAY = 86_400_000;
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (d: string) => Date.parse(`${d}T00:00:00.000Z`);

export interface ProfileLine {
  readonly topic: "how" | "range" | "now" | "hardDays" | "rhythm" | "history";
  readonly text: string;
  readonly basedOn: string;
}
export interface ProfileEvidence {
  hardRuns: readonly {
    from: string;
    to: string;
    days: number;
    load: number;
    dayAfter: "rest" | "easy" | "unknown" | null;
  }[];
  rest: {
    lastDayOff: string | null;
    daysSinceDayOff: number | null;
    longestDaysWithoutDayOff: number;
  };
}
export interface ProfileBalance {
  weeksCovered: number;
  hardWork: readonly { day: string; fellShort: boolean }[];
  turningUp: { ridesPerWeek: number; planned: number; plannedDone: number };
}
export interface ProfileFitness {
  today: number | null;
  fourWeeksAgo: number | null;
  fatigueToday: number | null;
  fatigueWeekAgo: number | null;
}

const NO_PLAN = "No season plan in btc: ask what the Rider is training for.";
const NO_RANGE = "No Fitness range: the season plan sets no Fitness to hold.";
const NO_HOLD = "Not worked out: there is no Fitness to hold to compare with.";
const NO_RUN =
  "No run of hard days done well in the last 12 weeks: start at 1.";
const SPREAD = 10;

const isNum = (v: number | null): v is number => typeof v === "number";

const upcoming = (plan: SeasonPlan, today: string) => {
  const found: { at: string; name: string; shown: string }[] = [];
  for (const g of plan.goals) {
    if (g.kind === "peak" && g.date >= today)
      found.push({ at: g.date, name: g.name, shown: g.date });
    if (g.kind === "raceSeason" && (g.start >= today || g.end >= today))
      found.push({ at: g.start, name: g.name, shown: g.start });
  }
  return found.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))[0];
};

const howLine = (plan: SeasonPlan | null, today: string): string => {
  if (!plan) return NO_PLAN;
  const next = upcoming(plan, today);
  if (next) return `Working towards ${next.name} on ${next.shown}.`;
  if (isNum(plan.holdFitness))
    return `Holds Fitness near ${plan.holdFitness} all year, with no event ahead.`;
  return "No event ahead and no Fitness to hold in the season plan.";
};

const nowLine = (
  hold: number | null,
  f: ProfileFitness,
  balance: ProfileBalance,
): string => {
  if (!isNum(hold)) return NO_HOLD;
  if (!isNum(f.today)) return "Not worked out: btc has no Fitness for today.";
  if (f.today > hold + SPREAD)
    return "Time to ease off: Fitness is above the range.";
  const fell = balance.hardWork.slice(-3).filter((h) => h.fellShort).length;
  if (
    isNum(f.fatigueToday) &&
    isNum(f.fatigueWeekAgo) &&
    f.fatigueToday > f.fatigueWeekAgo &&
    fell >= 2
  )
    return "Time to ease off: Fatigue is climbing and hard days are falling short.";
  if (isNum(f.fourWeeksAgo) && f.today - f.fourWeeksAgo >= 3)
    return `A top-up build: Fitness rose from ${f.fourWeeksAgo} to ${f.today} over the last 4 weeks.`;
  if (f.today < hold - SPREAD)
    return "A top-up build: Fitness is below the range.";
  if (f.today < hold)
    return "A top-up build: Fitness is in the lower half of the range.";
  return "Holding: Fitness is steady inside the range.";
};

export const trainingProfile = (
  evidence: ProfileEvidence,
  balance: ProfileBalance,
  plan: SeasonPlan | null,
  fitness: ProfileFitness,
  today: string,
): ProfileLine[] => {
  const hold = plan?.holdFitness ?? null;
  const well = evidence.hardRuns.filter(
    (r) =>
      !balance.hardWork.some(
        (h) => h.day >= r.from && h.day <= r.to && h.fellShort,
      ),
  );
  const best = Math.max(0, ...well.map((r) => r.days));
  const { ridesPerWeek, planned, plannedDone } = balance.turningUp;
  const { daysSinceDayOff, longestDaysWithoutDayOff } = evidence.rest;
  const weeks = balance.weeksCovered;
  return [
    {
      topic: "how",
      text: howLine(plan, today),
      basedOn: "The season plan's next event.",
    },
    {
      topic: "range",
      text: isNum(hold)
        ? `Fitness range ${hold - SPREAD} to ${hold + SPREAD}; Fitness today ${fitness.today ?? "not known"}.`
        : NO_RANGE,
      basedOn:
        "The Fitness to hold in the season plan (10 either side), and btc's Fitness for today.",
    },
    {
      topic: "now",
      text: nowLine(hold, fitness, balance),
      basedOn:
        "Fitness today and 4 weeks ago, Fatigue today and a week ago, and the last 3 hard indoor Rides.",
    },
    {
      topic: "hardDays",
      text:
        best > 0
          ? `Has completed up to ${best} hard days in a row well.`
          : NO_RUN,
      basedOn: `${evidence.hardRuns.length} runs of hard days in the last 12 weeks; a run counts as done well when no hard indoor Ride in it fell short of target.`,
    },
    {
      topic: "rhythm",
      text: `Rides ${ridesPerWeek} times a week and did ${plannedDone} of ${planned} planned Workouts; ${daysSinceDayOff ?? "no"} days since the last day off, and the longest stretch without one was ${longestDaysWithoutDayOff} days.`,
      basedOn:
        "Rides and plans of the last 4 weeks, and days off in the last 12 weeks.",
    },
    {
      topic: "history",
      text: `${weeks} weeks of Rides${weeks < 2 ? ": a new Rider, so give one small time target at a time, never load." : "."}`,
      basedOn: "The oldest Ride in the last 12 weeks.",
    },
  ];
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const isEvidence = (v: unknown): v is ProfileEvidence =>
  isRecord(v) && Array.isArray(v.hardRuns) && isRecord(v.rest);
const isBalance = (v: unknown): v is ProfileBalance =>
  isRecord(v) &&
  typeof v.weeksCovered === "number" &&
  Array.isArray(v.hardWork) &&
  isRecord(v.turningUp);

export const trainingProfileTools = (
  results: Pick<RideResultsDb, "listResults" | "getAnalysis">,
  daily: Pick<DailyFitnessDb, "range" | "before">,
  settings: Pick<SettingsDb, "allSettings">,
  plans: Pick<PlanRecordsDb, "list">,
  now: () => number,
): McpTool[] => {
  const evidenceTool = evidenceTools(results, daily, settings, now)[0];
  const balanceTool = balanceTools(results, daily, settings, plans, now)[0];
  return [
    {
      name: "get_training_profile",
      description:
        "A short profile of how the signed-in Rider trains, worked out afresh by btc from their Rides and season plan each time: how they train, their Fitness range, what they are doing now, how many hard days in a row they have completed well, how often they ride and rest, and how much history it rests on. Each line says what it is based on.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      async run(identity, args) {
        if (!evidenceTool || !balanceTool)
          return { ok: false, message: "The profile is not available." };
        const ev = await evidenceTool.run(identity, args);
        if (!ev.ok) return ev;
        const bal = await balanceTool.run(identity, args);
        if (!bal.ok) return bal;
        if (!isEvidence(ev.value) || !isBalance(bal.value))
          return { ok: false, message: "The profile is not available." };
        const today = utcDay(now());
        const rows = await daily.range(
          identity.userId,
          utcDay(dayMs(today) - 28 * DAY),
          today,
        );
        const at = (day: string) => rows.find((r) => r.day === day);
        const latest = [...rows]
          .sort((a, b) => (a.day < b.day ? -1 : 1))
          .at(-1);
        const ago = at(utcDay(dayMs(today) - 28 * DAY));
        const week = at(utcDay(dayMs(today) - 7 * DAY));
        const plan = seasonPlanFrom(
          (await settings.allSettings(identity.userId)).seasonPlan?.value,
        );
        const lines = trainingProfile(
          ev.value,
          bal.value,
          plan,
          {
            today: latest ? Math.round(latest.fitness) : null,
            fourWeeksAgo: ago ? Math.round(ago.fitness) : null,
            fatigueToday: latest ? Math.round(latest.fatigue) : null,
            fatigueWeekAgo: week ? Math.round(week.fatigue) : null,
          },
          today,
        );
        return {
          ok: true,
          value: {
            today,
            readThis:
              "This profile is worked out afresh from the Rider's Rides and season plan each time, and each line says what it rests on. Many Riders hold their Fitness all year within 10 either side of the Fitness they hold and never peak: for them never suggest periodisation, a taper or a peak. What the Rider is doing now comes from the evidence, never from a date; if the season plan's phase says otherwise, say so and ask. Hard days in a row are what the Rider has completed well, never what they say they can take. Never give the Rider a label for the kind of Rider they are.",
            lines,
          },
        };
      },
    },
  ];
};
