import type { McpTool } from "./mcp.js";
import type { RideRecord } from "./rideRecords.js";

export interface McpRideReads {
  listRange(userId: string, from: number, to: number): Promise<RideRecord[]>;
  getRecord(userId: string, id: string): Promise<RideRecord | null>;
}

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
const iso = (t: number) => new Date(t).toISOString();

const head = (r: RideRecord) => ({
  id: r.id,
  name: r.name,
  startedAt: iso(r.startedAt),
  durationSeconds: r.durationSeconds,
  load: r.load,
  outdoor: obj(r.summary).outdoor === true,
});

export const rideTools = (rides: McpRideReads): McpTool[] => [
  {
    name: "list_rides",
    description:
      "List the signed-in Rider's Rides that started between two days (UTC, both included), oldest first, 50 at a time. Pass the answer's next as cursor for the next page.",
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
      "One of the signed-in Rider's Rides: name, start, duration, load, outdoor or not, average power and heart rate, distance and its power graph.",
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
      return {
        ok: true,
        value: {
          ...head(r),
          averagePower: numOrNull(s.averagePower),
          averageHeartRate: numOrNull(s.averageHeartRate),
          distanceMeters: numOrNull(s.distanceMeters),
          powerGraph: graph.map((p) => ({
            percentOfFtp: obj(p).percentOfFtp,
            zone: obj(p).zone,
          })),
        },
      };
    },
  },
];
