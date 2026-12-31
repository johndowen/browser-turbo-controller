import { caloriesFromWorkKj } from "@turbo/core";
import type { McpTool } from "./mcp.js";
import type { RideRecord } from "./rideRecords.js";

export interface McpRideReads {
  listRange(userId: string, from: number, to: number): Promise<RideRecord[]>;
  getRecord(userId: string, id: string): Promise<RideRecord | null>;
}

export interface McpRideAnalyses {
  getAnalysis?(
    userId: string,
    id: string,
  ): Promise<{ analysis: unknown | null; hasPower: boolean } | null>;
}

const MAX_LAPS = 200;
const PAGE = 50;
const DAY = 86_400_000;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const BAD_DAYS =
  "from and to must be days written YYYY-MM-DD, from no later than to and at most 366 days apart.";

const day = (v: unknown): number | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00.000Z`);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10) === v ? t : null;
};

const skipOf = (cursor: unknown): number => {
  if (cursor === undefined) return 0;
  if (typeof cursor === "string" && /^\d+$/.test(cursor)) return Number(cursor);
  return -1;
};

const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v))
    : {};
const numOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const roundedOrNull = (v: unknown): number | null => {
  const n = numOrNull(v);
  return n === null ? null : Math.round(n);
};
const lapOf = (l: unknown) => ({
  label: obj(l).label,
  startSecond: obj(l).startSecond,
  durationSeconds: obj(l).sampleCount,
  averagePower: roundedOrNull(obj(l).averagePower),
  averageHeartRate: roundedOrNull(obj(l).averageHeartRate),
  targetPower: roundedOrNull(obj(l).averageTarget),
  targetAccuracy: roundedOrNull(obj(l).targetAccuracy),
  skipped: obj(l).skipped === true,
});
const iso = (t: number) => new Date(t).toISOString();

const figures = (r: RideRecord) => {
  const s = obj(r.summary);
  const distance = numOrNull(s.distanceMeters);
  const power = numOrNull(s.averagePower);
  const secs = r.durationSeconds;
  const speed =
    distance !== null && secs > 0
      ? Math.round((distance / secs) * 36) / 10
      : null;
  const calories =
    power !== null && secs >= 0
      ? Math.round(caloriesFromWorkKj((power * secs) / 1000))
      : null;
  return {
    distanceMeters: distance,
    averageSpeedKmPerHour: speed,
    caloriesKcalEstimate: calories,
  };
};

const head = (r: RideRecord) => {
  const summary = obj(r.summary);
  const outdoor = summary.outdoor === true;
  return {
    id: r.id,
    name: r.name,
    startedAt: iso(r.startedAt),
    durationSeconds: r.durationSeconds,
    load: r.load,
    outdoor,
    ...figures(r),
    climbMeters: outdoor ? numOrNull(summary.climbMeters) : null,
  };
};

export const rideTools = (
  rides: McpRideReads,
  analyses?: McpRideAnalyses,
): McpTool[] => [
  {
    name: "list_rides",
    description:
      "List the signed-in Rider's Rides that started between two days (UTC, both included), oldest first, 50 at a time, each with its distance in metres, average speed in km/h, calories and metres climbed. Calories are an estimate worked out from power. A figure btc does not have is null. Pass the answer's next as cursor for the next page.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "First day, YYYY-MM-DD" },
        to: { type: "string", description: "Last day, YYYY-MM-DD" },
        cursor: { type: "string", description: "next from the previous page" },
      },
      required: ["from", "to"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const from = day(args.from);
      const to = day(args.to);
      const skip = skipOf(args.cursor);
      if (
        from === null ||
        to === null ||
        from > to ||
        (to - from) / DAY > 366 ||
        !Number.isSafeInteger(skip) ||
        skip < 0
      )
        return { ok: false, message: BAD_DAYS };
      const live = (
        await rides.listRange(identity.userId, from, to + DAY)
      ).filter((r) => !r.deleted);
      const page = live.slice(skip, skip + PAGE);
      return {
        ok: true,
        value: {
          rides: page.map(head),
          next: skip + PAGE < live.length ? String(skip + PAGE) : null,
        },
      };
    },
  },
  {
    name: "get_ride_summary",
    description:
      "One of the signed-in Rider's Rides: name, start, duration, load, outdoor or not, distance in metres, average speed in km/h, calories, metres climbed, average power and heart rate, its power graph and, when it has them, its laps. Calories are an estimate worked out from power. A figure btc does not have is null.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "A Ride id from list_rides" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const none = { ok: false, message: "No Ride with that id." } as const;
      if (typeof args.id !== "string" || !ID.test(args.id)) return none;
      const r = await rides.getRecord(identity.userId, args.id);
      if (!r || r.deleted) return none;
      const s = obj(r.summary);
      const graph = Array.isArray(s.powerGraph) ? s.powerGraph : [];
      const found = await analyses?.getAnalysis?.(identity.userId, args.id);
      const rawLaps = obj(found?.analysis).laps;
      const laps = (Array.isArray(rawLaps) ? rawLaps : [])
        .slice(0, MAX_LAPS)
        .map(lapOf);
      return {
        ok: true,
        value: {
          ...head(r),
          averagePower: numOrNull(s.averagePower),
          averageHeartRate: numOrNull(s.averageHeartRate),
          powerGraph: graph.map((p) => ({
            percentOfFtp: obj(p).percentOfFtp,
            zone: obj(p).zone,
          })),
          ...(laps.length > 0 ? { laps } : {}),
        },
      };
    },
  },
];
