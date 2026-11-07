import { useEffect, useRef, useState } from "react";
import {
  FITNESS_RANGES, FORM_ZONES, MIN_FITNESS_DAYS, dailyLoads, dayReadout, fitnessSeries, fitnessStart, fitnessWindow, formZone, listRides, localDay, stepDay,
  type FitnessDay, type FitnessRange, type FormZone, type RideFileStore, type StartingForm,
} from "@turbo/core";
import { STEP_DAY_EVENT } from "./stepDayEvent.js";
import "./fitness.css";

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
const FITNESS_COLOUR = "#2c7be5";
const FATIGUE_COLOUR = "#e5702c";
const ZONE_COLOURS: Record<FormZone["name"], string> = {
  "Very fresh": "#d6e4ff", Fresh: "#d4f0d9", "Grey zone": "#e6e6e6", Optimal: "#fff0c2", "High risk": "#fbd0d0",
};

/** Fitness screen: Fitness and Fatigue, Form with zones and daily Load, over a chosen range, from Indoor Rides. */
export function FitnessView({ rideFiles, refreshKey, startingForm }: { rideFiles: RideFileStore; refreshKey: unknown; startingForm: StartingForm | null }) {
  const [series, setSeries] = useState<FitnessDay[] | null>(null);
  const [range, setRange] = useState<FitnessRange>("6 weeks");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listRides(rideFiles).then(
      // The series runs from the first Load to today so the lines are warmed up.
      (rides) => setSeries(fitnessSeries({ loads: dailyLoads(rides), finalDay: localDay(Date.now()), start: fitnessStart(startingForm) })),
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [rideFiles, refreshKey, startingForm?.asOf, startingForm?.fitness, startingForm?.fatigue]);

  const today = series && series.length > 0 ? series[series.length - 1]! : null;
  const days = series ? fitnessWindow(series, range) : [];
  return (
    <section className="fitness">
      <h2>Fitness</h2>
      {error ? <p role="alert">{error}</p> : null}
      {series && !today ? <p>No Rides yet. Finish an Indoor Ride to see your Fitness, Fatigue and Form.</p> : null}
      {today && series ? (
        <>
          <dl className="fitness-today">
            <div><dt>Fitness</dt><dd>{today.fitness.toFixed(1)}</dd></div>
            <div><dt>Fatigue</dt><dd>{today.fatigue.toFixed(1)}</dd></div>
            <div><dt>Form</dt><dd>{signed(today.form)} <small>{formZone(today.form).name}</small></dd></div>
          </dl>
          {series.length < MIN_FITNESS_DAYS ? (
            <p>
              Your first Ride was only {series.length} {series.length === 1 ? "day" : "days"} ago. Fitness, Fatigue and Form need
              at least {MIN_FITNESS_DAYS} days of history to draw a chart.
            </p>
          ) : (
            <>
              <div className="fitness-range" role="group" aria-label="Range">
                {FITNESS_RANGES.map((r) => (
                  <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>{r}</button>
                ))}
              </div>
              <FitnessChart days={days} />
            </>
          )}
        </>
      ) : null}
    </section>
  );
}

/** Position of a day's centre as a percentage of the width, shared by every panel so days line up. */
const xPct = (i: number, n: number) => ((i + 0.5) / n) * 100;

function FitnessChart({ days }: { days: readonly FitnessDay[] }) {
  const n = days.length;
  const [selected, setSelected] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const step = (delta: number) => setSelected((i) => stepDay(n, i, delta));
  const latestStep = useRef(step);
  latestStep.current = step;
  useEffect(() => setSelected(null), [days]);
  useEffect(() => {
    const el = plot.current;
    const onStep = (e: Event) => latestStep.current((e as CustomEvent<number>).detail);
    el?.addEventListener(STEP_DAY_EVENT, onStep);
    return () => el?.removeEventListener(STEP_DAY_EVENT, onStep);
  }, []);
  const readout = selected === null ? undefined : dayReadout(days, selected);
  const top = Math.max(10, ...days.map((d) => Math.max(d.fitness, d.fatigue))) * 1.1;
  const path = (pick: (d: FitnessDay) => number, y: (v: number) => number) =>
    days.map((d, i) => `${i === 0 ? "M" : "L"}${xPct(i, n).toFixed(2)} ${y(pick(d)).toFixed(2)}`).join(" ");
  const lineY = (v: number) => 100 - (v / top) * 100;

  const formMax = Math.max(25, ...days.map((d) => d.form)) + 5;
  const formMin = Math.min(-35, ...days.map((d) => d.form)) - 5;
  const formY = (v: number) => ((formMax - v) / (formMax - formMin)) * 100;

  const loadTop = Math.max(10, ...days.map((d) => d.load));
  return (
    <figure className="fitness-chart">
      <div className="fitness-readout" aria-live="polite">
        {readout ? (
          <dl>
            <div><dt>Date</dt><dd>{readout.date}</dd></div>
            <div><dt>Load</dt><dd>{readout.load.toFixed(0)}</dd></div>
            <div><dt>Fitness</dt><dd>{readout.fitness.toFixed(1)}</dd></div>
            <div><dt>Fatigue</dt><dd>{readout.fatigue.toFixed(1)}</dd></div>
            <div><dt>Form</dt><dd>{signed(readout.form)} <small>{readout.zone}</small></dd></div>
          </dl>
        ) : (
          <p>Hover a day, or focus the chart and press left or right, to read it.</p>
        )}
      </div>
      <div
        ref={plot}
        className="fitness-plot"
        tabIndex={0}
        role="group"
        aria-label="Fitness chart days"
        data-steps-days
        onFocus={() => setSelected((i) => i ?? n - 1)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setSelected(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))));
        }}
      >
        {selected !== null ? <div className="fitness-cursor" style={{ left: `${xPct(selected, n)}%` }} /> : null}
        <div className="fitness-panel" role="img" aria-label="Fitness and Fatigue">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={path((d) => d.fitness, lineY)} fill="none" stroke={FITNESS_COLOUR} strokeWidth={2} vectorEffect="non-scaling-stroke" />
            <path d={path((d) => d.fatigue, lineY)} fill="none" stroke={FATIGUE_COLOUR} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <div className="fitness-legend">
          <span style={{ color: FITNESS_COLOUR }}>▬ Fitness</span> <span style={{ color: FATIGUE_COLOUR }}>▬ Fatigue</span>
        </div>
        <div className="fitness-panel fitness-form" role="img" aria-label="Form with zones">
          {FORM_ZONES.map((z) => {
            const topPct = Math.max(0, formY(Math.min(z.to, formMax)));
            const bottomPct = Math.min(100, formY(Math.max(z.from, formMin)));
            return (
              <div key={z.name} className="fitness-zone" style={{ top: `${topPct}%`, height: `${bottomPct - topPct}%`, background: ZONE_COLOURS[z.name] }}>
                <span>{z.name}</span>
              </div>
            );
          })}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={path((d) => d.form, formY)} fill="none" stroke="#333" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <div className="fitness-legend">Form</div>
        <div className="fitness-panel fitness-load" role="img" aria-label="Daily Load">
          {days.map((d, i) => (
            <div key={d.date} className="fitness-bar" title={`${d.date}: Load ${d.load.toFixed(0)}`}
              style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%`, height: `${(d.load / loadTop) * 100}%` }} />
          ))}
        </div>
      </div>
      <figcaption className="fitness-legend">
        Daily Load <span className="fitness-dates">{days[0]!.date} to {days[n - 1]!.date}</span>
      </figcaption>
    </figure>
  );
}
