import { analyseRide } from "./analysis.js";
import { localDay } from "./fitness.js";
import { isOutdoorRideId, readOutdoorRide } from "./outdoorStore.js";
import { foldRideFile } from "./ride.js";
import type { RideFileStore } from "./ridefile.js";

export const BEST_DURATIONS = [
  { seconds: 5, label: "5 seconds" },
  { seconds: 60, label: "1 minute" },
  { seconds: 300, label: "5 minutes" },
  { seconds: 1200, label: "20 minutes" },
] as const;

const MAX_STEP_MS = 1500;

export type BestWatts = readonly (number | null)[];

export function rideBests(
  samples: readonly { ts: number; power: number }[],
): BestWatts {
  return BEST_DURATIONS.map(({ seconds }) => {
    let best: number | null = null;
    let start = 0;
    let sum = 0;
    let previous = Number.NEGATIVE_INFINITY;
    samples.forEach((s, i) => {
      if (s.ts - previous > MAX_STEP_MS) {
        start = i;
        sum = 0;
      }
      previous = s.ts;
      sum += s.power;
      if (i - start >= seconds) sum -= samples[start++]?.power ?? 0;
      if (i - start + 1 === seconds && (best === null || sum / seconds > best))
        best = sum / seconds;
    });
    return best;
  });
}

export interface RideBests {
  readonly id: string;
  readonly startedAt: number;
  readonly bests: BestWatts;
  readonly outdoor: boolean;
}

function powerSamples(id: string, lines: readonly string[]) {
  if (!isOutdoorRideId(id)) {
    analyseRide(lines);
    return foldRideFile(lines).samples;
  }
  const imported = readOutdoorRide(lines);
  if (!imported) return null;
  return imported.samples.flatMap((s) =>
    s.power === null ? [] : [{ ts: s.ts, power: s.power }],
  );
}

export async function storedRideBests(
  store: RideFileStore,
  rides: readonly { id: string; startedAt: number; outdoor: boolean }[],
): Promise<RideBests[]> {
  const out: RideBests[] = [];
  for (const r of rides) {
    try {
      const samples = powerSamples(r.id, await store.read(r.id));
      if (!samples) continue;
      out.push({
        id: r.id,
        startedAt: r.startedAt,
        bests: rideBests(samples),
        outdoor: r.outdoor,
      });
    } catch {}
  }
  return out;
}

export interface PowerBest {
  readonly seconds: number;
  readonly label: string;
  readonly best: {
    watts: number;
    rideId: string;
    startedAt: number;
    outdoor: boolean;
  } | null;
}

export function powerBests(
  rides: readonly RideBests[],
  fromDay: string | null,
): PowerBest[] {
  const inRange = rides.filter(
    (r) => fromDay === null || localDay(r.startedAt) >= fromDay,
  );
  return BEST_DURATIONS.map(({ seconds, label }, k) => {
    let best: PowerBest["best"] = null;
    for (const r of inRange) {
      const watts = r.bests[k];
      if (watts === null || watts === undefined) continue;
      if (
        !best ||
        watts > best.watts ||
        (watts === best.watts && r.startedAt > best.startedAt)
      )
        best = {
          watts,
          rideId: r.id,
          startedAt: r.startedAt,
          outdoor: r.outdoor,
        };
    }
    return { seconds, label, best };
  });
}
