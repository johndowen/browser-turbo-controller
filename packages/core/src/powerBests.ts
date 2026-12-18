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
  store: Pick<RideFileStore, "read">,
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

export function bestsOfLines(
  summary: { id: string; startedAt: number; outdoor: boolean },
  lines: readonly string[],
): RideBests | null {
  const outdoor =
    isOutdoorRideId(summary.id) || readOutdoorRide(lines) !== null;
  const samples = powerSamples(
    outdoor ? `outdoor:${summary.id}` : summary.id,
    lines,
  );
  return samples
    ? {
        id: summary.id,
        startedAt: summary.startedAt,
        bests: rideBests(samples),
        outdoor: outdoor || summary.outdoor,
      }
    : null;
}

export interface AllBests {
  readonly bests: RideBests[];
  readonly kept: RideBests[];
}

export async function allRideBests(input: {
  rides: readonly { id: string; startedAt: number; outdoor: boolean }[];
  kept: readonly RideBests[];
  read: (id: string) => Promise<readonly string[] | null>;
}): Promise<AllBests> {
  const held = new Map(input.kept.map((k) => [k.id, k]));
  const bests: RideBests[] = [];
  for (const r of input.rides) {
    const known = held.get(r.id);
    if (known) {
      bests.push(known);
      continue;
    }
    try {
      const lines = await input.read(r.id);
      const found = lines ? bestsOfLines(r, lines) : null;
      if (found) bests.push(found);
    } catch {}
  }
  return { bests, kept: bests };
}

export interface NewBest {
  readonly label: string;
  readonly watts: number;
}

export function newBests(
  all: readonly RideBests[],
  ride: RideBests,
): NewBest[] {
  const before = all.filter(
    (r) => r.id !== ride.id && r.startedAt <= ride.startedAt,
  );
  return BEST_DURATIONS.flatMap(({ label }, k) => {
    const watts = ride.bests[k];
    if (watts === null || watts === undefined) return [];
    const top = Math.max(
      Number.NEGATIVE_INFINITY,
      ...before.map((r) => r.bests[k] ?? Number.NEGATIVE_INFINITY),
    );
    return watts > top ? [{ label, watts: Math.round(watts) }] : [];
  });
}
