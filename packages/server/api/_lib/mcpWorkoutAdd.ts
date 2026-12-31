import { parseWorkout } from "@turbo/core";
import type { AiToolsDb } from "./aiTools.js";
import type { McpTool } from "./mcp.js";
import type { SettingsDb } from "./settings.js";

export interface AiWorkoutRow {
  id: string;
  name: string;
  text: string;
  at: number;
  madeBy: string;
  madeByName: string;
}

export interface AiWorkoutsDb {
  add(userId: string, row: AiWorkoutRow): Promise<void>;
}

const OFF =
  'This Rider has not let AI tools add Workouts. They can turn on "Let AI tools add Workouts and plans" in btc Settings, AI tools.';
const NO_CLIENT =
  "Only an AI tool connected through btc's sign-in can add Workouts.";
const BAD_NAME = "name must be 1 to 200 characters.";
const BAD_TEXT = "That Workout's text can't be read.";

export const workoutAddTools = (
  store: AiWorkoutsDb,
  settings: Pick<SettingsDb, "allSettings">,
  aiTools: Pick<AiToolsDb, "get">,
  now: () => number,
  newId: () => string,
): McpTool[] => [
  {
    name: "add_workout",
    description:
      "Save a new Workout to the signed-in Rider's btc, when the Rider has let AI tools add Workouts. Give a name and the Workout's text.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "1 to 200 characters" },
        text: { type: "string", description: "The Workout's text" },
      },
      required: ["name", "text"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const all = await settings.allSettings(identity.userId);
      if (all.aiToolsAdd?.value !== true) return { ok: false, message: OFF };
      if (!identity.clientId) return { ok: false, message: NO_CLIENT };
      const { name, text } = args;
      if (typeof name !== "string" || name.length < 1 || name.length > 200)
        return { ok: false, message: BAD_NAME };
      if (typeof text !== "string") return { ok: false, message: BAD_TEXT };
      const parsed = parseWorkout(text);
      if (!parsed.ok || parsed.workout.steps.length === 0)
        return { ok: false, message: BAD_TEXT };
      const tool = await aiTools.get(identity.userId, identity.clientId);
      const id = newId();
      await store.add(identity.userId, {
        id,
        name,
        text,
        at: now(),
        madeBy: identity.clientId,
        madeByName: tool?.name ?? "",
      });
      return {
        ok: true,
        value: {
          id,
          name,
          durationSeconds: parsed.workout.steps.reduce(
            (n, s) => n + s.durationSeconds,
            0,
          ),
        },
      };
    },
  },
];
