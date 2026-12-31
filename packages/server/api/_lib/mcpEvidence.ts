import { zoneOf } from "@turbo/core";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import type { RideResultsDb } from "./rideResults.js";
import type { SettingsDb } from "./settings.js";

const DAYS = 84;
const DAY = 86_400_000;
const NO_FTP = "Set an FTP in btc first: zones are worked out from it.";
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDay = (d: string, n: number) =>
  utcDay(Date.parse(`${d}T00:00:00.000Z`) + n * DAY);
const gap = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / DAY);

type Mark = "hard" | "easy" | "unknown";
type DayAfter = "rest" | "easy" | "unknown" | null;

const markOf = (hasPower: boolean, z3: number, z5: number): Mark => {
  if (!hasPower) return "unknown";
  return z3 >= 1200 || z5 >= 480 ? "hard" : "easy";
};

const dayAfterOf = (after: string, today: string, marks: Mark[]): DayAfter => {
  if (after >= today) return null;
  if (marks.length === 0) return "rest";
  return marks.includes("unknown") ? "unknown" : "easy";
};

export const evidenceTools = (
  results: Pick<RideResultsDb, "listResults">,
  daily: Pick<DailyFitnessDb, "range">,
  settings: Pick<SettingsDb, "allSettings">,
  now: () => number,
): McpTool[] => [
  {
    name: "get_training_evidence",
    description:
      "The signed-in Rider's evidence of how they train over the last 12 weeks (84 days up to today, UTC), at their FTP today: each Ride marked hard, easy or unknown with its minutes in Zones 3 to 7 and Zones 5 to 7 (hard is 20 minutes or more in Zones 3 to 7, or 8 minutes or more in Zones 5 to 7; a Ride without power is unknown), each run of hard days in a row with its days, load and what the Rider did the day after, and their days off.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(identity) {
      const ftp = (await settings.allSettings(identity.userId)).ftp?.value;
      if (typeof ftp !== "number" || !Number.isFinite(ftp) || ftp <= 0)
        return { ok: false, message: NO_FTP };
      const today = utcDay(now());
      const from = addDay(today, 1 - DAYS);
      const fromMs = Date.parse(`${from}T00:00:00.000Z`);
      const endMs = Date.parse(`${today}T00:00:00.000Z`) + DAY;
      const all = await results.listResults(identity.userId, {
        samples: false,
        drift: false,
        only: "bands",
      });
      const rides = all
        .filter((r) => r.startedAt >= fromMs && r.startedAt < endMs)
        .sort((a, b) => a.startedAt - b.startedAt)
        .map((r) => {
          let z3 = 0;
          let z5 = 0;
          if (r.hasPower)
            for (const [watts, secs] of Object.entries(r.powerBands)) {
              const z = zoneOf((Number(watts) / ftp) * 100);
              if (z >= 2) z3 += secs;
              if (z >= 4) z5 += secs;
            }
          const mark = markOf(r.hasPower, z3, z5);
          return {
            id: r.id,
            day: utcDay(r.startedAt),
            outdoor: r.outdoor,
            mark,
            minutesZones3to7: r.hasPower ? Math.floor(z3 / 60) : null,
            minutesZones5to7: r.hasPower ? Math.floor(z5 / 60) : null,
          };
        });
      const rows = await daily.range(identity.userId, from, today);
      const loadOf = (d: string) =>
        rows.filter((r) => r.day === d).reduce((s, r) => s + r.load, 0);
      const marksOn = (d: string) =>
        rides.filter((r) => r.day === d).map((r) => r.mark);
      const hardDays = [
        ...new Set(rides.filter((r) => r.mark === "hard").map((r) => r.day)),
      ].sort();
      const spans: { start: string; end: string; days: number }[] = [];
      for (const d of hardDays) {
        const last = spans.at(-1);
        if (last && addDay(last.end, 1) === d) {
          last.end = d;
          last.days += 1;
        } else spans.push({ start: d, end: d, days: 1 });
      }
      const hardRuns = spans.map(({ start, end, days }) => {
        let load = 0;
        for (let d = start; d <= end; d = addDay(d, 1)) load += loadOf(d);
        const after = addDay(end, 1);
        return {
          from: start,
          to: end,
          days,
          load: Math.round(load),
          dayAfter: dayAfterOf(after, today, marksOn(after)),
        };
      });
      const ridden = new Set(rides.map((r) => r.day));
      let lastDayOff: string | null = null;
      let longest = 0;
      let streak = 0;
      for (let d = from; d < today; d = addDay(d, 1)) {
        if (ridden.has(d)) {
          streak += 1;
          if (streak > longest) longest = streak;
        } else {
          streak = 0;
          lastDayOff = d;
        }
      }
      return {
        ok: true,
        value: {
          today,
          from,
          ftp,
          rides,
          hardRuns,
          rest: {
            lastDayOff,
            daysSinceDayOff:
              lastDayOff === null ? null : gap(lastDayOff, today),
            longestDaysWithoutDayOff: longest,
          },
        },
      };
    },
  },
];
