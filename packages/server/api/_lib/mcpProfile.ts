import type { RideBests } from "@turbo/core";
import { PROFILE_DAYS, powerBests, powerProfile, ZONES } from "@turbo/core";
import type { McpTool } from "./mcp.js";
import type { RideResultsDb } from "./rideResults.js";
import type { SettingsDb } from "./settings.js";

const DAY = 86_400_000;
const inputSchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
};
const FROM_PERCENT = [0, 56, 76, 91, 106, 121, 151];
const TO_PERCENT = [55, 75, 90, 105, 120, 150, null];

const counted = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

export const profileTools = (
  results: Pick<RideResultsDb, "listResults">,
  settings: Pick<SettingsDb, "allSettings">,
  now: () => number,
): McpTool[] => [
  {
    name: "get_power_profile",
    description:
      "The signed-in Rider's Power Profile over the last 90 days: best watts, watts per kilo and percentile for 5 seconds, 1, 5 and 20 minutes, and their weakest duration.",
    inputSchema,
    async run(identity) {
      const all = await settings.allSettings(identity.userId);
      const weightKg = counted(all.riderWeight?.value);
      const birthYear = all.birthYear?.value;
      const compareWith = all.compareWith?.value;
      const rows = await results.listResults(identity.userId, {
        samples: false,
        drift: false,
        only: "bests",
      });
      const bests: RideBests[] = rows.map((r) => ({
        id: r.id,
        startedAt: r.startedAt,
        outdoor: r.outdoor,
        bests: r.hasPower ? r.bests : r.bests.map(() => null),
      }));
      const at = now();
      const profile = powerProfile({
        bests,
        now: at,
        weightKg,
        birthYear,
        compareWith,
      });
      const best = powerBests(
        bests.filter((r) => r.startedAt > at - PROFILE_DAYS * DAY),
        null,
      );
      return {
        ok: true,
        value: {
          days: PROFILE_DAYS,
          ageGroup: profile.ageGroup,
          comparedWith: compareWith === "women" ? "women" : "men",
          durations: best.map((b, i) => ({
            seconds: b.seconds,
            label: b.label,
            watts: b.best ? b.best.watts : null,
            wattsPerKg:
              b.best && weightKg !== null
                ? Math.round((b.best.watts / weightKg) * 100) / 100
                : null,
            percentile: profile.percentiles[i] ?? null,
            rideId: b.best ? b.best.rideId : null,
          })),
          weakest: profile.weakest
            ? {
                seconds: profile.weakest.seconds,
                zone: profile.weakest.zoneId,
                sentence: profile.weakest.sentence,
              }
            : null,
          needsWeight: profile.needsWeight,
        },
      };
    },
  },
  {
    name: "get_settings",
    description:
      "The signed-in Rider's settings that shape their numbers: FTP, weight, threshold heart rate and power zones in percent of FTP and in watts.",
    inputSchema,
    async run(identity) {
      const all = await settings.allSettings(identity.userId);
      const ftp = counted(all.ftp?.value);
      const watts = (p: number | null) =>
        ftp === null || p === null ? null : Math.round((ftp * p) / 100);
      return {
        ok: true,
        value: {
          ftp,
          weightKg: counted(all.riderWeight?.value),
          thresholdHeartRate: counted(all.thresholdHeartRate?.value),
          zones: ZONES.map((z, i) => ({
            zone: z.id,
            name: z.name,
            fromPercent: FROM_PERCENT[i] ?? 0,
            toPercent: TO_PERCENT[i] ?? null,
            fromWatts: watts(FROM_PERCENT[i] ?? 0),
            toWatts: watts(TO_PERCENT[i] ?? null),
          })),
        },
      };
    },
  },
];
