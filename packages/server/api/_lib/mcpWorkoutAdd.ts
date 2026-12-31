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
  countMade(userId: string): Promise<number>;
  updateMade(
    userId: string,
    clientId: string,
    row: { id: string; name: string; text: string; at: number },
  ): Promise<boolean>;
  removeMade(userId: string, clientId: string, id: string): Promise<boolean>;
}

const MAX_SECONDS = 4 * 3600;
const MAX_PERCENT_FTP = 150;
const MAX_HARD_SECONDS = 60;
const MAX_MADE = 20;

const TOO_LONG = "A Workout from an AI tool can be at most 4 hours long.";
const TOO_HARD =
  "A Workout from an AI tool can't ask for more than 150% of FTP for over a minute.";
const NEED_FTP =
  "Set an FTP in btc first: a Workout in watts is checked against it.";
const TOO_MANY =
  "This Rider already has 20 Workouts from AI tools, the most btc keeps. They can remove one in btc first.";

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
      'Saves a new Workout to the signed-in Rider\'s Workouts, marked as made by this AI tool. First show the Rider the Workout and save it only once they say yes. Works only while the Rider has "Let AI tools add Workouts and plans" on in btc Settings, AI tools. At most 4 hours, never above 150% of FTP for over a minute, and at most 20 Workouts from AI tools at once.',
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
      const steps = parsed.workout.steps;
      const total = steps.reduce((n, s) => n + s.durationSeconds, 0);
      if (total > MAX_SECONDS) return { ok: false, message: TOO_LONG };
      const ftp = all.ftp?.value;
      const ftpNum = typeof ftp === "number" && ftp > 0 ? ftp : 0;
      if (steps.some((s) => s.target.unit === "w") && !ftpNum)
        return { ok: false, message: NEED_FTP };
      let run = 0;
      for (const s of steps) {
        const t = s.target;
        const level = t.kind === "steady" ? t.value : Math.min(t.from, t.to);
        const pct = t.unit === "w" ? (level / ftpNum) * 100 : level;
        run = pct > MAX_PERCENT_FTP ? run + s.durationSeconds : 0;
        if (run > MAX_HARD_SECONDS) return { ok: false, message: TOO_HARD };
      }
      if ((await store.countMade(identity.userId)) >= MAX_MADE)
        return { ok: false, message: TOO_MANY };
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
          durationSeconds: total,
        },
      };
    },
  },
];

const NOT_FOUND =
  "btc has no Workout with that id that this AI tool made and the Rider hasn't changed since.";

export const workoutEditTools = (
  store: AiWorkoutsDb,
  settings: Pick<SettingsDb, "allSettings">,
  now: () => number,
): McpTool[] => [
  {
    name: "edit_workout",
    description:
      'Changes a Workout this AI tool added, until the Rider saves it in btc. Same limits as add_workout. Works only while the Rider has "Let AI tools add Workouts and plans" on in btc Settings, AI tools.',
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The Workout's id" },
        name: { type: "string", description: "1 to 200 characters" },
        text: { type: "string", description: "The Workout's text" },
      },
      required: ["id", "name", "text"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const all = await settings.allSettings(identity.userId);
      if (all.aiToolsAdd?.value !== true) return { ok: false, message: OFF };
      if (!identity.clientId) return { ok: false, message: NO_CLIENT };
      const { id, name, text } = args;
      if (typeof id !== "string") return { ok: false, message: NOT_FOUND };
      if (typeof name !== "string" || name.length < 1 || name.length > 200)
        return { ok: false, message: BAD_NAME };
      if (typeof text !== "string") return { ok: false, message: BAD_TEXT };
      const parsed = parseWorkout(text);
      if (!parsed.ok || parsed.workout.steps.length === 0)
        return { ok: false, message: BAD_TEXT };
      const steps = parsed.workout.steps;
      const total = steps.reduce((n, s) => n + s.durationSeconds, 0);
      if (total > MAX_SECONDS) return { ok: false, message: TOO_LONG };
      const ftp = all.ftp?.value;
      const ftpNum = typeof ftp === "number" && ftp > 0 ? ftp : 0;
      if (steps.some((s) => s.target.unit === "w") && !ftpNum)
        return { ok: false, message: NEED_FTP };
      let run = 0;
      for (const s of steps) {
        const t = s.target;
        const level = t.kind === "steady" ? t.value : Math.min(t.from, t.to);
        const pct = t.unit === "w" ? (level / ftpNum) * 100 : level;
        run = pct > MAX_PERCENT_FTP ? run + s.durationSeconds : 0;
        if (run > MAX_HARD_SECONDS) return { ok: false, message: TOO_HARD };
      }
      const done = await store.updateMade(identity.userId, identity.clientId, {
        id,
        name,
        text,
        at: now(),
      });
      if (!done) return { ok: false, message: NOT_FOUND };
      return { ok: true, value: { id, name, durationSeconds: total } };
    },
  },
  {
    name: "remove_workout",
    description:
      'Removes a Workout this AI tool added, until the Rider saves it in btc. Works only while the Rider has "Let AI tools add Workouts and plans" on in btc Settings, AI tools.',
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "The Workout's id" } },
      required: ["id"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const all = await settings.allSettings(identity.userId);
      if (all.aiToolsAdd?.value !== true) return { ok: false, message: OFF };
      if (!identity.clientId) return { ok: false, message: NO_CLIENT };
      const { id } = args;
      if (typeof id !== "string") return { ok: false, message: NOT_FOUND };
      const done = await store.removeMade(
        identity.userId,
        identity.clientId,
        id,
      );
      if (!done) return { ok: false, message: NOT_FOUND };
      return { ok: true, value: { id, removed: true } };
    },
  },
];
