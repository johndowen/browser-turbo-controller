import { estimatePlanLoad } from "@turbo/core";
import type { AiToolsDb } from "./aiTools.js";
import type { McpTool } from "./mcp.js";
import { checkWorkout } from "./mcpWorkoutAdd.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideRecord } from "./rideRecords.js";
import type { SettingsDb } from "./settings.js";
import type { WorkoutRecordsDb } from "./workoutRecords.js";

export interface AiPlanRow {
  date: string;
  name: string;
  text: string;
  load: number | null;
  at: number;
  planName: string;
  madeBy: string;
  madeByName: string;
}

export interface AiPlansDb {
  addMade(userId: string, rows: AiPlanRow[]): Promise<string[]>;
}

const DAY = 86_400_000;
const MAX_DAYS = 84;

const OFF =
  'This Rider has not let AI tools add Workouts. They can turn on "Let AI tools add Workouts and plans" in btc Settings, AI tools.';
const NO_CLIENT =
  "Only an AI tool connected through btc's sign-in can add Workouts.";
const BAD_NAME = "name must be 1 to 200 characters.";
const BAD_DAYS =
  "days must be 1 to 84 days, each with a date and either a workoutId or a name and text.";
const OUT_OF_RANGE = "That day is not between today and 12 weeks ahead.";
const RIDDEN = "The Rider has already ridden that day.";
const PLANNED = "The Rider already has a Workout planned that day.";
const NO_WORKOUT = "No Workout with that id.";
const REPEATED = "That day is already in this plan.";

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const validDays = (days: unknown): days is Record<string, unknown>[] =>
  Array.isArray(days) &&
  days.length >= 1 &&
  days.length <= MAX_DAYS &&
  days.every(
    (d) =>
      isObject(d) &&
      typeof d.date === "string" &&
      (typeof d.workoutId === "string" ||
        (d.name !== undefined && d.text !== undefined)),
  );

const dayStart = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00.000Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date)
    return null;
  return ms;
};

export const planAddTools = (
  plans: AiPlansDb,
  existing: Pick<PlanRecordsDb, "list">,
  workouts: Pick<WorkoutRecordsDb, "list">,
  rides: {
    listRange(userId: string, from: number, to: number): Promise<RideRecord[]>;
  },
  settings: Pick<SettingsDb, "allSettings">,
  aiTools: Pick<AiToolsDb, "get">,
  now: () => number,
): McpTool[] => [
  {
    name: "add_plan",
    description:
      "Puts a named plan on the signed-in Rider's Calendar, marked as made by this AI tool: up to 84 days from today to 12 weeks ahead, one Workout a day, each one of the Rider's saved Workouts (workoutId from list_workouts) or a Workout written for that day (name and text in the format of add_workout). It fills empty days only and answers which days were added and why any were refused. First show the Rider the plan and save it only once they say yes. Works only while the Rider has \"Let AI tools add Workouts and plans\" on in btc Settings, AI tools. Each Workout has the limits of add_workout.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "The plan's name, 1 to 200 characters",
        },
        days: {
          type: "array",
          maxItems: 84,
          items: {
            type: "object",
            properties: {
              date: { type: "string", description: "YYYY-MM-DD" },
              workoutId: { type: "string" },
              name: { type: "string" },
              text: { type: "string" },
            },
            required: ["date"],
            additionalProperties: false,
          },
        },
      },
      required: ["name", "days"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const { userId } = identity;
      const all = await settings.allSettings(userId);
      if (all.aiToolsAdd?.value !== true) return { ok: false, message: OFF };
      const { clientId } = identity;
      if (!clientId) return { ok: false, message: NO_CLIENT };
      const planName = args.name;
      if (
        typeof planName !== "string" ||
        planName.length < 1 ||
        planName.length > 200
      )
        return { ok: false, message: BAD_NAME };
      const days = args.days;
      if (!validDays(days)) return { ok: false, message: BAD_DAYS };
      const taken = new Set((await existing.list(userId)).map((p) => p.date));
      const saved = await workouts.list(userId);
      const at = now();
      const todayStart = Math.floor(at / DAY) * DAY;
      const ridden = (
        await rides.listRange(userId, todayStart, todayStart + DAY)
      ).some(
        (r) =>
          !r.deleted &&
          r.startedAt >= todayStart &&
          r.startedAt < todayStart + DAY,
      );
      const ftp = all.ftp?.value;
      const hr = all.thresholdHeartRate?.value;
      const ftpNum = typeof ftp === "number" && ftp > 0 ? ftp : null;
      const hrNum = typeof hr === "number" && hr > 0 ? hr : null;
      const reasons = new Map<number, string>();
      const rows: { index: number; row: AiPlanRow }[] = [];
      const seen = new Set<string>();
      const tool = await aiTools.get(userId, clientId);
      for (const [index, day] of days.entries()) {
        const date = String(day.date);
        const ms = dayStart(date);
        const offset = ms === null ? -1 : (ms - todayStart) / DAY;
        if (ms === null || offset < 0 || offset > MAX_DAYS - 1) {
          reasons.set(index, OUT_OF_RANGE);
          continue;
        }
        if (seen.has(date)) {
          reasons.set(index, REPEATED);
          continue;
        }
        if (taken.has(date)) {
          reasons.set(index, PLANNED);
          continue;
        }
        if (offset === 0 && ridden) {
          reasons.set(index, RIDDEN);
          continue;
        }
        let name: unknown = day.name;
        let text: unknown = day.text;
        if (typeof day.workoutId === "string") {
          const found = saved.find((w) => w.id === day.workoutId);
          if (!found) {
            reasons.set(index, NO_WORKOUT);
            continue;
          }
          name = found.name;
          text = found.text;
        }
        const checked = checkWorkout(all, name, text);
        if (!checked.ok) {
          reasons.set(index, checked.message);
          continue;
        }
        seen.add(date);
        rows.push({
          index,
          row: {
            date,
            name: checked.name,
            text: checked.text,
            load: estimatePlanLoad(checked.text, ftpNum, hrNum),
            at,
            planName,
            madeBy: clientId,
            madeByName: tool?.name ?? "",
          },
        });
      }
      let added: string[] = [];
      if (rows.length > 0) {
        const answered = new Set(
          await plans.addMade(
            userId,
            rows.map((r) => r.row),
          ),
        );
        for (const r of rows) {
          if (answered.has(r.row.date)) added.push(r.row.date);
          else reasons.set(r.index, PLANNED);
        }
      }
      added = added.sort();
      const refused = days.flatMap((day, index) => {
        const reason = reasons.get(index);
        return reason === undefined
          ? []
          : [{ date: typeof day.date === "string" ? day.date : "", reason }];
      });
      return { ok: true, value: { added, refused } };
    },
  },
];
