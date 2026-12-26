import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { durabilityLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { median } from "./DurabilityCard.js";
import type { AccountDurabilityRide } from "./ridesSync.js";

export const TREND_MIN_RIDES = 4;

export interface DriftPoint {
  id: string;
  startedAt: number;
  decoupling: number;
}

export function driftPoints(
  rides: readonly AccountDurabilityRide[],
): DriftPoint[] {
  const points: DriftPoint[] = [];
  for (const r of rides) {
    if (r.decoupling !== null) {
      points.push({
        id: r.id,
        startedAt: r.startedAt,
        decoupling: r.decoupling,
      });
    }
  }
  return points.sort((a, b) => a.startedAt - b.startedAt);
}

export function driftDirection(points: readonly DriftPoint[]): string {
  const n = points.length;
  if (n === 0) {
    return "No Ride has a drift figure yet. Steady riding in Z2–Z3 for 20\u00a0minutes or more gives one.";
  }
  if (n < TREND_MIN_RIDES) {
    return `Too few Rides to show a direction: ${n} ${n === 1 ? "Ride has" : "Rides have"} a drift figure, and a direction needs ${TREND_MIN_RIDES}.`;
  }
  const k = Math.floor(n / 2);
  const older = median(points.slice(0, k).map((p) => p.decoupling));
  const newer = median(points.slice(n - k).map((p) => p.decoupling));
  const span = `a median of ${older.toFixed(1)}% over your earliest ${k} Rides, and ${newer.toFixed(1)}% over your latest ${k}.`;
  const change = newer - older;
  if (change <= -1) {
    return `Going down: ${span} Lower drift means heart rate holds steadier against power.`;
  }
  if (change >= 1) {
    return `Going up: ${span} Heart rate is rising more against power than it did.`;
  }
  return `Holding steady: ${span}`;
}

export function DriftTrendChart({
  rides,
  onOpen,
}: {
  rides: readonly AccountDurabilityRide[];
  onOpen: (id: string) => void;
}) {
  const points = driftPoints(rides);
  const first = points[0]?.startedAt ?? 0;
  const last = points[points.length - 1]?.startedAt ?? 0;
  const values = points.map((p) => p.decoupling);
  const top = Math.max(10, Math.ceil(Math.max(...values)));
  const bottom = Math.min(0, Math.floor(Math.min(...values)));
  const yOf = (d: number) => ((top - d) / (top - bottom)) * 100;
  const xOf = (p: DriftPoint, i: number) => {
    if (points.length === 1) return 50;
    if (last === first) return (i / (points.length - 1)) * 100;
    return ((p.startedAt - first) / (last - first)) * 100;
  };
  const placed = points.map((p, i) => ({
    ...p,
    x: xOf(p, i),
    y: yOf(p.decoupling),
  }));
  return (
    <section className="drift-trend" aria-label="Heart-rate drift over time">
      <h3>Heart-rate drift over time</h3>
      <p>{driftDirection(points)}</p>
      {placed.length > 0 ? (
        <div className="drift-trend-plot">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              className="drift-trend-limit"
              x1="0"
              x2="100"
              y1={yOf(5)}
              y2={yOf(5)}
            />
            <polyline
              className="drift-trend-line"
              fill="none"
              points={placed.map((p) => `${p.x},${p.y}`).join(" ")}
            />
          </svg>
          <span
            className="drift-trend-tag"
            ref={(el) => el?.style.setProperty("--limit-y", `${yOf(5)}%`)}
          >
            5%
          </span>
          <ol aria-label="Rides with a drift figure, oldest first">
            {placed.map((p) => {
              const label = `Ride of ${new Date(p.startedAt).toLocaleDateString()}: ${p.decoupling.toFixed(1)}% drift`;
              return (
                <li
                  key={p.id}
                  ref={(el) => {
                    el?.style.setProperty("--point-x", `${p.x}%`);
                    el?.style.setProperty("--point-y", `${p.y}%`);
                  }}
                >
                  <button
                    type="button"
                    className="drift-trend-point"
                    aria-label={label}
                    title={label}
                    onClick={() => onOpen(p.id)}
                  />
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

function TrendQuery({
  client,
  onOpen,
}: {
  client: NonNullable<React.ContextType<typeof QueryClientContext>>;
  onOpen: (id: string) => void;
}) {
  const { token } = useAccountAuth();
  const query = useQuery({
    queryKey: ["rideDrift"],
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: token !== null,
    queryFn: async () => {
      if (!token) throw new Error("Sign in required.");
      const found = await durabilityLoader(client, token)();
      if (found === null) throw new Error("No drift.");
      return found;
    },
  });
  if (query.data === undefined) return null;
  return <DriftTrendChart rides={query.data} onOpen={onOpen} />;
}

export function RideDriftTrend({ onOpen }: { onOpen: (id: string) => void }) {
  const client = useContext(QueryClientContext);
  if (!client) return null;
  return <TrendQuery client={client} onOpen={onOpen} />;
}
