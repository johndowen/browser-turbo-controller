import { FITNESS_DAYS } from "@turbo/core";
import { Card } from "./components.js";
import type { AccountDurabilityRide } from "./ridesSync.js";

export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  return sorted.length % 2 === 1
    ? upper
    : ((sorted[mid - 1] ?? upper) + upper) / 2;
};

const signed = (n: number): string => `${n > 0 ? "+" : ""}${n}`;

export function DurabilityCard({
  rides,
  now,
}: {
  rides: readonly AccountDurabilityRide[];
  now: number;
}) {
  const recent = rides
    .filter((r) => {
      const age = (now - r.startedAt) / 86_400_000;
      return age >= 0 && age < FITNESS_DAYS;
    })
    .sort((a, b) => b.startedAt - a.startedAt);
  const decoupled = recent.filter((r) => r.decoupling !== null);
  const reps = recent.filter((r) => r.threshold !== null);
  const latestDecoupling = decoupled[0]?.decoupling ?? null;
  const latestReps = reps[0]?.threshold ?? null;
  const middle = median(decoupled.map((r) => r.decoupling ?? 0));
  const rise = median(reps.map((r) => r.threshold?.rise ?? 0));
  return (
    <Card
      as="section"
      className="fitness-durability"
      aria-label="Heart rate against power"
    >
      <h2>Heart rate against power</h2>
      {decoupled.length === 0 && reps.length === 0 ? (
        <p>
          A steady Z2–Z3 effort of 20 minutes or more, or two or more Z4 reps of
          3 minutes or more at the same power, gives one.
        </p>
      ) : null}
      {decoupled.length > 0 ? (
        <div>
          <h3>Aerobic decoupling</h3>
          <p>
            Median {middle.toFixed(1)}% over {decoupled.length}{" "}
            {decoupled.length === 1 ? "Ride" : "Rides"},{" "}
            {middle < 5 ? "holding steady" : "drifting"}. Latest Ride:{" "}
            {(latestDecoupling ?? 0).toFixed(1)}%.
          </p>
        </div>
      ) : null}
      {reps.length > 0 && latestReps ? (
        <div>
          <h3>Z4 reps at the same power</h3>
          <p>
            {latestReps.reps} × {latestReps.minutes} min at {latestReps.watts}{" "}
            W: {signed(latestReps.rise)} bpm from first to last rep
          </p>
          <p>
            Median rise {signed(Math.round(rise))} bpm over {reps.length}{" "}
            {reps.length === 1 ? "Ride" : "Rides"}.
          </p>
        </div>
      ) : null}
    </Card>
  );
}
