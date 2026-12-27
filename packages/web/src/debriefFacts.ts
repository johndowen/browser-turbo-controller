import {
  type Analysis,
  durabilityOf,
  type FourWeekRide,
  fourWeeksCompared,
  newBests,
  type RideBests,
  type RideFacts,
  rideBests,
  rideFacts,
} from "@turbo/core";
import type { AccountBandRide } from "./loadBaseline.js";

export function debriefFacts({
  analysis,
  rideId,
  thresholdHeartRate,
  accountRides,
  fitnessRides = null,
  bands = null,
}: {
  analysis: Analysis;
  rideId: string;
  thresholdHeartRate: number | null;
  accountRides: readonly RideBests[] | null;
  fitnessRides?:
    | readonly { id: string; startedAt: number; durationSeconds: number }[]
    | null;
  bands?: readonly AccountBandRide[] | null;
}): RideFacts {
  const { time, power, heartRate } = analysis.chart;
  const points = time.map((t, i) => ({
    ts: t * 1000,
    power: power[i] ?? null,
    heartRate: heartRate[i] ?? null,
  }));
  const watts = points.flatMap((p) =>
    p.power === null ? [] : [{ ts: p.ts, power: p.power }],
  );
  const fresh =
    accountRides && watts.length > 0
      ? newBests(accountRides, {
          id: rideId,
          startedAt: analysis.startedAt,
          bests: rideBests(watts),
          outdoor: false,
        })
      : [];
  const byId = new Map((bands ?? []).map((b) => [b.id, b]));
  const fourWeeks =
    fitnessRides && bands
      ? fourWeeksCompared(
          fitnessRides.map(
            (r): FourWeekRide => ({
              ...r,
              powerBands: byId.get(r.id)?.powerBands,
            }),
          ),
          { id: rideId, startedAt: analysis.startedAt },
          analysis.ftp,
        )
      : null;
  return rideFacts({
    fourWeeks,
    analysis,
    durability: durabilityOf(points, analysis.ftp),
    newBests: fresh,
    day: null,
    weakness: null,
    thresholdHeartRate,
  });
}
