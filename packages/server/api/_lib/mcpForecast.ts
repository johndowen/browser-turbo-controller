import { FATIGUE_DAYS, FITNESS_DAYS } from "@turbo/core";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import type { PlanRecordsDb } from "./planRecords.js";

const DAYS = 30;
const DAY = 86_400_000;
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDay = (d: string, n: number) =>
  utcDay(Date.parse(`${d}T00:00:00.000Z`) + n * DAY);
const one = (n: number) => Math.round(n * 10) / 10;

export const forecastTools = (
  daily: Pick<DailyFitnessDb, "before">,
  plans: Pick<PlanRecordsDb, "list">,
  now: () => number,
): McpTool[] => [
  {
    name: "get_fitness_forecast",
    description:
      "The signed-in Rider's Fitness, Fatigue and Form for each of the next 30 days, if they ride only what they have planned.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(identity) {
      const today = utcDay(now());
      const last = await daily.before(identity.userId, "9999-12-31");
      if (!last) return { ok: true, value: { today, days: [] } };
      const planned = new Map<string, number>();
      for (const p of await plans.list(identity.userId))
        if (p.date >= today)
          planned.set(p.date, (planned.get(p.date) ?? 0) + (p.load ?? 0));
      const keepFitness = Math.exp(-1 / FITNESS_DAYS);
      const keepFatigue = Math.exp(-1 / FATIGUE_DAYS);
      let fitness = last.fitness;
      let fatigue = last.fatigue;
      if (last.day === today) {
        const todays = planned.get(today) ?? 0;
        fitness += todays * (1 - keepFitness);
        fatigue += todays * (1 - keepFatigue);
      }
      const days: unknown[] = [];
      const end = addDay(today, DAYS);
      for (let d = addDay(last.day, 1); d <= end; d = addDay(d, 1)) {
        const load = planned.get(d) ?? 0;
        const form = fitness - fatigue;
        fitness = fitness * keepFitness + load * (1 - keepFitness);
        fatigue = fatigue * keepFatigue + load * (1 - keepFatigue);
        if (d > today)
          days.push({
            day: d,
            plannedLoad: Math.round(load),
            fitness: one(fitness),
            fatigue: one(fatigue),
            form: one(form),
          });
      }
      return { ok: true, value: { today, days } };
    },
  },
];
