import { seasonPhase, seasonPlanFrom } from "@turbo/core";
import type { McpTool } from "./mcp.js";
import type { SettingsDb } from "./settings.js";

export const seasonTools = (
  settings: Pick<SettingsDb, "allSettings">,
  now: () => number,
): McpTool[] => [
  {
    name: "get_season_plan",
    description:
      "The signed-in Rider's season plan: the Fitness they hold, each goal with its kind, name, dates and target Fitness, and today's phase with btc's reason for it.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(identity) {
      const all = await settings.allSettings(identity.userId);
      const today = new Date(now()).toISOString().slice(0, 10);
      const plan = seasonPlanFrom(all.seasonPlan?.value);
      if (!plan) {
        return {
          ok: true,
          value: {
            today,
            plan: null,
            message: "This Rider has no season plan in btc.",
          },
        };
      }
      const { phase, reason } = seasonPhase(plan, today);
      return {
        ok: true,
        value: {
          today,
          holdFitness: plan.holdFitness,
          goals: plan.goals.map((g) =>
            g.kind === "peak"
              ? { ...g, targetFitness: g.targetFitness ?? null }
              : g,
          ),
          phase,
          phaseReason: reason,
        },
      };
    },
  },
];
