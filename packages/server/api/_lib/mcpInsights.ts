import { seasonPlanFrom } from "@turbo/core";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import { balanceTools } from "./mcpBalance.js";
import { evidenceTools } from "./mcpEvidence.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideResultsDb } from "./rideResults.js";
import type { SettingsDb } from "./settings.js";

const DAY = 86_400_000;
const MAX = 5;
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

interface Target {
  zones1to2: number;
  zone3: number;
  zones4to7: number;
}
export interface InsightEvidence {
  rest: {
    lastDayOff: string | null;
    daysSinceDayOff: number | null;
    longestDaysWithoutDayOff: number;
  };
}
export interface InsightBalance {
  weeksCovered: number;
  hardWork: {
    id: string;
    powerOfTarget: number | null;
    fellShort: boolean;
  }[];
  load: {
    last7Days: number;
    weeklyAverageBefore: number;
    ratio: number | null;
  };
  zoneShare: {
    phase: string | null;
    percent: { [K in keyof Target]: number | null };
    target: Target | null;
  };
}
export interface InsightFitness {
  fitness: number | null;
  holdFitness: number | null;
}
export interface Insight {
  kind: string;
  sentence: string;
  numbers: Record<string, number>;
  why: string;
  sure: "low" | "high";
}

const ZONE_WHY =
  "The target share is a starting point for your phase; far from it, your mix of easy and hard riding may not fit what you are training for.";
const FAR = 10;
const ZONES: { key: keyof Target; name: string }[] = [
  { key: "zones1to2", name: "Zones 1 to 2" },
  { key: "zone3", name: "Zone 3" },
  { key: "zones4to7", name: "Zones 4 to 7" },
];

const zoneInsights = (b: InsightBalance, sure: "low" | "high"): Insight[] => {
  const { phase, percent, target } = b.zoneShare;
  if (!phase || !target) return [];
  const away = (k: keyof Target) => (percent[k] ?? 0) - target[k];
  if (away("zones1to2") <= -FAR && away("zone3") >= FAR)
    return [
      {
        kind: "easy-too-hard",
        sentence: `Only ${percent.zones1to2}% of your riding in the last 4 weeks was in Zones 1 to 2 (target ${target.zones1to2}% for ${phase}) and ${percent.zone3}% was in Zone 3 (target ${target.zone3}%): your easy riding is too hard.`,
        numbers: {
          zones1to2: percent.zones1to2 ?? 0,
          zone3: percent.zone3 ?? 0,
          targetZones1to2: target.zones1to2,
          targetZone3: target.zone3,
        },
        why: ZONE_WHY,
        sure,
      },
    ];
  return ZONES.filter((z) => Math.abs(away(z.key)) >= FAR).map((z) => ({
    kind: "zone-share",
    sentence: `${percent[z.key]}% of your riding in the last 4 weeks was in ${z.name}, against a target of ${target[z.key]}% for ${phase}.`,
    numbers: { percent: percent[z.key] ?? 0, target: target[z.key] },
    why: ZONE_WHY,
    sure,
  }));
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const isEvidence = (v: unknown): v is InsightEvidence =>
  isRecord(v) && isRecord(v.rest);
const isBalance = (v: unknown): v is InsightBalance =>
  isRecord(v) &&
  typeof v.weeksCovered === "number" &&
  Array.isArray(v.hardWork) &&
  isRecord(v.load) &&
  isRecord(v.zoneShare) &&
  isRecord(v.zoneShare.percent);

export const trainingInsights = (
  evidence: InsightEvidence,
  balance: InsightBalance,
  fitness: InsightFitness,
): Insight[] => {
  const sure = balance.weeksCovered < 4 ? "low" : "high";
  const out: Insight[] = [];
  const { load } = balance;
  if (load.ratio !== null && load.ratio >= 1.5)
    out.push({
      kind: "load-rising",
      sentence: `Your load in the last 7 days is ${load.last7Days}, ${load.ratio} times your weekly average of ${load.weeklyAverageBefore} in the 4 weeks before.`,
      numbers: {
        last7Days: load.last7Days,
        weeklyAverageBefore: load.weeklyAverageBefore,
        ratio: load.ratio,
      },
      why: "Load rising by half or more in one week raises the risk of illness, injury and hard days that fall short.",
      sure,
    });
  const last = balance.hardWork.slice(-3);
  const fell = last.filter((h) => h.fellShort);
  if (fell.length >= 2) {
    const lowest = Math.min(
      ...fell.map((h) => h.powerOfTarget ?? Number.POSITIVE_INFINITY),
    );
    const known = Number.isFinite(lowest);
    out.push({
      kind: "hard-falling-short",
      sentence: `${fell.length} of your last ${last.length} hard indoor Rides fell short of target${known ? `; the lowest was ${lowest}% of target` : ""}.`,
      numbers: {
        fellShort: fell.length,
        of: last.length,
        ...(known ? { lowestPowerOfTarget: lowest } : {}),
      },
      why: "Falling short on hard days is a sign of fatigue, and rest usually helps more than more hard work. Power against target alone never shows a Ride went well, because the trainer holds the target in ERG mode: read the heart rate beside it.",
      sure,
    });
  }
  const { daysSinceDayOff, longestDaysWithoutDayOff } = evidence.rest;
  if (daysSinceDayOff !== null && daysSinceDayOff >= 10)
    out.push({
      kind: "no-day-off",
      sentence: `You have ridden ${daysSinceDayOff} days since your last day off; your longest run without one in the last 12 weeks is ${longestDaysWithoutDayOff} days.`,
      numbers: { daysSinceDayOff, longestDaysWithoutDayOff },
      why: "Days off are when the body adapts to hard work; a long run without one builds fatigue.",
      sure,
    });
  if (
    fitness.fitness !== null &&
    fitness.holdFitness !== null &&
    fitness.fitness < fitness.holdFitness
  )
    out.push({
      kind: "fitness-low",
      sentence: `Your Fitness is ${fitness.fitness}, below the ${fitness.holdFitness} you plan to hold.`,
      numbers: { fitness: fitness.fitness, holdFitness: fitness.holdFitness },
      why: "Fitness under the level you plan to hold means recent riding has not kept up with your plan.",
      sure,
    });
  return [...out, ...zoneInsights(balance, sure)].slice(0, MAX);
};

export const insightsTools = (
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
      name: "get_training_insights",
      description:
        "Up to five plain-sentence insights about the signed-in Rider's training, worked out by btc's fixed rules with no AI, most important first: each with the numbers behind it, why it matters and how sure btc is (low under 4 weeks of Rides). The numbers come from get_training_evidence and get_training_balance. With nothing worth saying, it says so.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      async run(identity, args) {
        if (!evidenceTool || !balanceTool)
          return { ok: false, message: "Insights are not available." };
        const ev = await evidenceTool.run(identity, args);
        if (!ev.ok) return ev;
        const bal = await balanceTool.run(identity, args);
        if (!bal.ok) return bal;
        if (!isEvidence(ev.value) || !isBalance(bal.value))
          return { ok: false, message: "Insights are not available." };
        const today = utcDay(now());
        const latest = await daily.before(
          identity.userId,
          utcDay(Date.parse(`${today}T00:00:00.000Z`) + DAY),
        );
        const plan = seasonPlanFrom(
          (await settings.allSettings(identity.userId)).seasonPlan?.value,
        );
        const insights = trainingInsights(ev.value, bal.value, {
          fitness: latest ? Math.round(latest.fitness) : null,
          holdFitness: plan?.holdFitness ?? null,
        });
        return {
          ok: true,
          value: {
            today,
            readThis:
              "These insights come from btc's fixed rules on the Rider's own numbers, not from AI, most important first; sure is low under 4 weeks of Rides. Power against target alone never shows a hard Ride went well: the trainer holds the target in ERG mode, so read the heart rate beside it. Target zone shares are starting points for the phase, not rules. A day off is normal and never a failure. This is a training opinion, not medical advice.",
            insights,
            ...(insights.length === 0
              ? { message: "Nothing stands out in the last 12 weeks." }
              : {}),
          },
        };
      },
    },
  ];
};
