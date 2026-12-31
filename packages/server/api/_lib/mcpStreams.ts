import type { McpTool } from "./mcp.js";
import type { McpRideReads } from "./mcpRides.js";
import type { RideResult } from "./rideResults.js";

export interface McpResultReads {
  getResult(userId: string, id: string): Promise<RideResult | null>;
}

export interface McpDailyReads {
  takeReads(
    userId: string,
    day: string,
    count: number,
    limit: number,
  ): Promise<boolean>;
}

const DAILY_READS = 100;
const OVER_LIMIT =
  "Today's 100 Rides in full detail are used up. Reading a Ride in full detail starts again at 00:00 UTC.";
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_POINTS = 21_600;
const BAD_STEP = "step must be a whole number of seconds from 1 to 60.";

type Field = "power" | "heartRate" | "cadence";
type Group = Record<Field, { sum: number; n: number }>;

const mean = (g: { sum: number; n: number }): number | null =>
  g.n === 0 ? null : Math.round(g.sum / g.n);

const pointsFor = (seconds: readonly number[], step: number): number =>
  new Set(seconds.map((s) => Math.floor(s / step))).size;

export const streamTools = (
  results: McpResultReads,
  rides: McpRideReads,
  daily: McpDailyReads,
  now: () => number,
): McpTool[] => [
  {
    name: "get_ride_stream",
    description:
      "One of the signed-in Rider's Rides second by second: power, heart rate and cadence, or their averages over a step of 2 to 60 seconds. At most 21600 points an answer.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "A Ride id from list_rides" },
        step: {
          type: "integer",
          minimum: 1,
          maximum: 60,
          description: "Seconds per point, 1 when left out",
        },
      },
      required: ["id"],
      additionalProperties: false,
    },
    async run(identity, args) {
      const none = { ok: false, message: "No Ride with that id." } as const;
      if (typeof args.id !== "string" || !ID.test(args.id)) return none;
      const record = await rides.getRecord(identity.userId, args.id);
      if (!record || record.deleted) return none;
      const step = args.step === undefined ? 1 : args.step;
      if (
        typeof step !== "number" ||
        !Number.isInteger(step) ||
        step < 1 ||
        step > 60
      )
        return { ok: false, message: BAD_STEP };
      const day = new Date(now()).toISOString().slice(0, 10);
      if (!(await daily.takeReads(identity.userId, day, 1, DAILY_READS)))
        return { ok: false, message: OVER_LIMIT };
      const result = await results.getResult(identity.userId, args.id);
      if (!result) return none;
      const seconds = result.samples.map((s) => s.second);
      if (pointsFor(seconds, step) > MAX_POINTS) {
        let least = step + 1;
        while (pointsFor(seconds, least) > MAX_POINTS) least += 1;
        return {
          ok: false,
          message: `This Ride has too many seconds for step ${step}. Ask again with a step of at least ${least}.`,
        };
      }
      const groups = new Map<number, Group>();
      for (const s of result.samples) {
        const key = Math.floor(s.second / step);
        let g = groups.get(key);
        if (!g) {
          g = {
            power: { sum: 0, n: 0 },
            heartRate: { sum: 0, n: 0 },
            cadence: { sum: 0, n: 0 },
          };
          groups.set(key, g);
        }
        for (const f of ["power", "heartRate", "cadence"] as const) {
          const v: unknown = s[f];
          if (typeof v === "number" && Number.isFinite(v)) {
            g[f].sum += v;
            g[f].n += 1;
          }
        }
      }
      const keys = [...groups.keys()].sort((a, b) => a - b);
      const col = (f: Field) =>
        keys.map((k) => {
          const g = groups.get(k);
          return g ? mean(g[f]) : null;
        });
      return {
        ok: true,
        value: {
          id: args.id,
          step,
          second: keys.map((k) => k * step),
          power: col("power"),
          heartRate: col("heartRate"),
          cadence: col("cadence"),
        },
      };
    },
  },
];
