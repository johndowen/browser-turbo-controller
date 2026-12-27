import {
  type Analysis,
  durabilityOf,
  newBests,
  type RideBests,
  type RideFacts,
  rideBests,
  rideFacts,
} from "@turbo/core";

export function debriefFacts({
  analysis,
  rideId,
  thresholdHeartRate,
  accountRides,
}: {
  analysis: Analysis;
  rideId: string;
  thresholdHeartRate: number | null;
  accountRides: readonly RideBests[] | null;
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
  return rideFacts({
    analysis,
    durability: durabilityOf(points, analysis.ftp),
    newBests: fresh,
    day: null,
    weakness: null,
    thresholdHeartRate,
  });
}
