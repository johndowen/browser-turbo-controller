import { useEffect, useState } from "react";
import { dailyLoads, fitnessSeries, listRides, localDay, type FitnessDay, type RideFileStore } from "@turbo/core";
import "./fitness.css";

const WEEKS = 6;
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

/** Fitness screen: Fitness and Fatigue over the last 6 weeks and today's Form, from Indoor Rides. */
export function FitnessView({ rideFiles, refreshKey }: { rideFiles: RideFileStore; refreshKey: unknown }) {
  const [days, setDays] = useState<FitnessDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listRides(rideFiles).then(
      (rides) => {
        const now = new Date();
        const first = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - WEEKS * 7 + 1).getTime());
        // Start earlier than the window so the lines are warmed up, then show only the window.
        const series = fitnessSeries({ loads: dailyLoads(rides), finalDay: localDay(now.getTime()) });
        const today = localDay(now.getTime());
        const shown = series.filter((d) => d.date >= first);
        setDays(shown.length > 0 && shown[shown.length - 1]!.date === today ? shown : []);
      },
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [rideFiles, refreshKey]);

  const today = days && days.length > 0 ? days[days.length - 1]! : null;
  return (
    <section className="fitness">
      <h2>Fitness</h2>
      {error ? <p role="alert">{error}</p> : null}
      {days && !today ? <p>No Rides in the last 6 weeks. Finish an Indoor Ride to see your Fitness, Fatigue and Form.</p> : null}
      {today && days ? (
        <>
          <dl className="fitness-today">
            <div><dt>Fitness</dt><dd>{today.fitness.toFixed(1)}</dd></div>
            <div><dt>Fatigue</dt><dd>{today.fatigue.toFixed(1)}</dd></div>
            <div><dt>Form</dt><dd>{signed(today.form)}</dd></div>
          </dl>
          <FitnessChart days={days} />
        </>
      ) : null}
    </section>
  );
}

function FitnessChart({ days }: { days: readonly FitnessDay[] }) {
  const w = 600;
  const h = 200;
  const top = Math.max(10, ...days.map((d) => Math.max(d.fitness, d.fatigue))) * 1.1;
  const x = (i: number) => (days.length < 2 ? w / 2 : (i / (days.length - 1)) * w);
  const y = (v: number) => h - (v / top) * h;
  const line = (pick: (d: FitnessDay) => number) => days.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(pick(d)).toFixed(1)}`).join(" ");
  return (
    <figure className="fitness-chart">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Fitness and Fatigue over the last 6 weeks">
        <path d={line((d) => d.fitness)} fill="none" stroke="#2c7be5" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <path d={line((d) => d.fatigue)} fill="none" stroke="#e5702c" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption>
        <span style={{ color: "#2c7be5" }}>▬ Fitness</span> <span style={{ color: "#e5702c" }}>▬ Fatigue</span>
        <span className="fitness-dates"> {days[0]!.date} to {days[days.length - 1]!.date}</span>
      </figcaption>
    </figure>
  );
}
