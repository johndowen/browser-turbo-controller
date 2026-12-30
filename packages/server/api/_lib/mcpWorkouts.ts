import { parseWorkout } from "@turbo/core";
import type { McpTool } from "./mcp.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { WorkoutRecordsDb } from "./workoutRecords.js";

const DAY = 86_400_000;
const BAD_DAYS =
  "from and to must be days written YYYY-MM-DD, from no later than to and at most 366 days apart.";
const NO_WORKOUT = "No Workout with that id.";
const BAD_TEXT = "That Workout's text can't be read.";

const day = (v: unknown): number | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00.000Z`);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10) === v ? t : null;
};

const compare = (a: string, b: string): number => {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};

const PAGE = 50;
const BAD_CURSOR = "cursor must be the next of the previous answer.";
const CURSOR_PROP = {
  type: "string",
  description: "The next of the previous answer, to get the following 50",
};
const offset = (v: unknown): number | null => {
  if (v === undefined) return 0;
  return typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : null;
};
const page = <T>(all: T[], start: number) => ({
  items: all.slice(start, start + PAGE),
  next: start + PAGE < all.length ? String(start + PAGE) : null,
});

export const workoutTools = (
  workouts: Pick<WorkoutRecordsDb, "list">,
  plans: Pick<PlanRecordsDb, "list">,
): McpTool[] => [
  {
    name: "list_workouts",
    description:
      "The signed-in Rider's saved Workouts: id and name, sorted by name, 50 at a time (next gives the cursor for the following 50).",
    inputSchema: {
      type: "object",
      properties: { cursor: CURSOR_PROP },
      additionalProperties: false,
    },
    async run(identity, args) {
      const start = offset(args.cursor);
      if (start === null) return { ok: false, message: BAD_CURSOR };
      const rows = await workouts.list(identity.userId);
      const sorted = rows
        .map((r) => ({ id: r.id, name: r.name }))
        .sort((a, b) => a.name.localeCompare(b.name) || compare(a.id, b.id));
      const { items, next } = page(sorted, start);
      return { ok: true, value: { workouts: items, next } };
    },
  },
  {
    name: "get_workout",
    description:
      "One of the signed-in Rider's saved Workouts: name, total seconds and its steps with their targets.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "A Workout id from list_workouts" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const rows = await workouts.list(identity.userId);
      const row =
        typeof args.id === "string" ? rows.find((r) => r.id === args.id) : null;
      if (!row) return { ok: false, message: NO_WORKOUT };
      const parsed = parseWorkout(row.text);
      if (!parsed.ok) return { ok: false, message: BAD_TEXT };
      const steps = parsed.workout.steps.map((s) => ({
        label: s.label,
        durationSeconds: s.durationSeconds,
        target:
          s.target.kind === "ramp"
            ? {
                kind: "ramp",
                from: s.target.from,
                to: s.target.to,
                unit: s.target.unit,
              }
            : { kind: "steady", value: s.target.value, unit: s.target.unit },
        repeat: s.repetition
          ? { index: s.repetition.index, count: s.repetition.count }
          : null,
      }));
      return {
        ok: true,
        value: {
          id: row.id,
          name: row.name,
          durationSeconds: steps.reduce((n, s) => n + s.durationSeconds, 0),
          steps,
        },
      };
    },
  },
  {
    name: "list_planned_workouts",
    description:
      "The Workouts the signed-in Rider has planned between two days (both included), with name, date and load, by date, 50 at a time (next gives the cursor for the following 50).",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "First day, YYYY-MM-DD" },
        to: { type: "string", description: "Last day, YYYY-MM-DD" },
        cursor: CURSOR_PROP,
      },
      required: ["from", "to"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const from = day(args.from);
      const to = day(args.to);
      if (from === null || to === null || from > to || (to - from) / DAY > 366)
        return { ok: false, message: BAD_DAYS };
      const start = offset(args.cursor);
      if (start === null) return { ok: false, message: BAD_CURSOR };
      const lo = String(args.from);
      const hi = String(args.to);
      const rows = await plans.list(identity.userId);
      const planned = rows
        .filter((r) => r.date >= lo && r.date <= hi)
        .sort((a, b) => compare(a.date, b.date))
        .map((r) => ({
          date: r.date,
          name: r.name,
          load: r.load === null ? null : Math.round(r.load),
        }));
      const { items, next } = page(planned, start);
      return { ok: true, value: { planned: items, next } };
    },
  },
];
