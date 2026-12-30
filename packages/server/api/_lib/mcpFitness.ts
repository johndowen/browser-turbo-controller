import { ZONES, zoneOf } from "@turbo/core";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import type { RideResultsDb } from "./rideResults.js";
import type { SettingsDb } from "./settings.js";

const DAY = 86_400_000;
const BAD_DAYS =
  "from and to must be days written YYYY-MM-DD, from no later than to and at most 366 days apart.";
const NO_FTP = "Set an FTP in btc first: zones are worked out from it.";

const day = (v: unknown): number | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00.000Z`);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10) === v ? t : null;
};

const span = (args: Record<string, unknown>) => {
  const from = day(args.from);
  const to = day(args.to);
  if (from === null || to === null || from > to || (to - from) / DAY > 366)
    return null;
  return { from, to };
};

const inputSchema = {
  type: "object",
  properties: {
    from: { type: "string", description: "First day, YYYY-MM-DD" },
    to: { type: "string", description: "Last day, YYYY-MM-DD" },
  },
  required: ["from", "to"],
  additionalProperties: false,
};

export const fitnessTools = (
  daily: Pick<DailyFitnessDb, "range">,
  results: Pick<RideResultsDb, "listResults">,
  settings: Pick<SettingsDb, "allSettings">,
): McpTool[] => [
  {
    name: "get_fitness",
    description:
      "The signed-in Rider's Fitness, Fatigue, Form and load for each day between two days (both included), as btc last worked them out.",
    inputSchema,
    async run(identity, args) {
      const s = span(args);
      if (!s) return { ok: false, message: BAD_DAYS };
      const rows = await daily.range(
        identity.userId,
        String(args.from),
        String(args.to),
      );
      return {
        ok: true,
        value: {
          days: rows.map((r) => ({
            day: r.day,
            fitness: Math.round(r.fitness),
            fatigue: Math.round(r.fatigue),
            form: Math.round(r.form),
            load: Math.round(r.load),
          })),
        },
      };
    },
  },
  {
    name: "get_time_in_zones",
    description:
      "Seconds the signed-in Rider rode in each power zone (Z1 to Z7) on Rides that started between two days (UTC, both included), at their FTP today.",
    inputSchema,
    async run(identity, args) {
      const s = span(args);
      if (!s) return { ok: false, message: BAD_DAYS };
      const stored = (await settings.allSettings(identity.userId)).ftp?.value;
      if (typeof stored !== "number" || !Number.isFinite(stored) || stored <= 0)
        return { ok: false, message: NO_FTP };
      const all = await results.listResults(identity.userId, {
        samples: false,
        drift: false,
        only: "bands",
      });
      const seconds: number[] = ZONES.map(() => 0);
      let ridesWithoutPower = 0;
      for (const r of all) {
        if (r.startedAt < s.from || r.startedAt >= s.to + DAY) continue;
        if (!r.hasPower) {
          ridesWithoutPower += 1;
          continue;
        }
        for (const [watts, secs] of Object.entries(r.powerBands)) {
          const i = zoneOf((Number(watts) / stored) * 100);
          seconds[i] = (seconds[i] ?? 0) + secs;
        }
      }
      return {
        ok: true,
        value: {
          ftp: stored,
          zones: ZONES.map((z, i) => ({
            zone: z.id,
            name: z.name,
            seconds: seconds[i],
          })),
          ridesWithoutPower,
        },
      };
    },
  },
];
