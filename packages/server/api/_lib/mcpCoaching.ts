import type { McpTool } from "./mcp.js";

const COACHING = {
  steps: [
    "When the Rider asks what to do today, read get_training_profile, get_training_insights, get_training_evidence, get_training_balance and get_season_plan, list_planned_workouts for today and list_workouts.",
    "Give three insights, each with its number, then one recommendation, an easier option and a harder one, and what would change the advice. Rest is always a possible recommendation.",
    "Work out from the evidence whether this Rider overdoes it, never pushes, or is balanced. Hold back the first, give the second one clear hard session, and keep the third going. Tell the Rider what the numbers show, never a label.",
    "Work out how many hard days in a row the Rider can take from the runs they completed well, and their load. Start at 1, and raise it only on evidence, never because the Rider says so. Falling short on a hard day ends the run early. Falling short on two hard days running means rest.",
    "Suggest a full day off every 7 to 10 days.",
    "Ask how the Rider slept and how their legs feel. The answer can make the day easier, never harder than the evidence supports.",
    "Use sleep, recovery and food data from the Rider's other connections when they are there, and say what is missing when they are not. When they disagree with btc, say so and lean to the easier option.",
    "Pick today's activity from what is already planned first, then the saved Workouts, then a new idea. An easy outdoor Ride always counts.",
    "Many Riders hold their Fitness all year and never peak. For a Rider with a Fitness to hold and no event ahead, treat 10 either side of that number as their normal range, and never suggest periodisation, a taper or a peak. Work out what they are doing now from the evidence, not from a date: Fitness rising over the last 4 weeks, or in the lower half of the range, is a top-up build; steady inside the range is holding; above the range, or Fatigue climbing with hard days falling short, is time to ease off. A top-up build can come at any time of year. Use the target zone share for what they are doing now, and if the season plan says something else, say so and ask.",
    "The target shares of riding time (Zones 1 to 2 / Zone 3 / Zones 4 to 7: base 80/15/5, build 75/10/15, peak and race season 80/5/15, hold 80/10/10) are starting points, not rules.",
    "Be direct, give the reason, and leave the choice to the Rider.",
    "It is a training opinion, not medical advice. If the Rider mentions illness, injury or chest pain, stop suggesting training and tell them to rest or see a doctor.",
  ],
  newRider: [
    "A new Rider has under 2 weeks of Rides, or is back after 3 weeks or more off. Give one small time target at a time, never load.",
    "First Ride: 20 to 30 easy minutes.",
    "First week: 3 Rides and 90 minutes, with no hard day.",
    "Second week: 3 Rides and 2 hours; one can have a few short brisk efforts.",
    "Then an FTP test and the usual advice.",
    "Praise turning up. A missed day shrinks the target and is never called a failure.",
  ],
  noSeasonPlan: "With no season plan, ask what the Rider is training for.",
};

export const coachingTools = (): McpTool[] => [
  {
    name: "get_coaching_steps",
    description:
      "btc's coaching steps for a balanced answer to what the Rider should do today: call this first whenever the Rider asks what to do today or how to train this week, and follow the steps. They say which btc tools to read and how to weigh them. They hold no Rider data.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run() {
      return { ok: true, value: { ...COACHING } };
    },
  },
];
