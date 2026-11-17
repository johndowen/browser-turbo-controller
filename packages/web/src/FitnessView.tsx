// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
// biome-ignore-all lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard focusable
// biome-ignore-all lint/a11y/noSvgWithoutTitle: decorative SVG, labelled by surrounding element; separate accessibility review
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
import {
  type Analysis,
  analyseRide,
  dayReadout,
  FITNESS_RANGES,
  type FitnessDay,
  type FitnessRange,
  FORM_ZONES,
  type FormZone,
  fitnessStart,
  fitnessWindow,
  formZone,
  indoorRideBests,
  type Library,
  listRides,
  localDay,
  MIN_FITNESS_DAYS,
  powerBests,
  type RideBests,
  type RideFileStore,
  type StartingForm,
  stepDay,
  trainingCalendar,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Card,
  EmptyState,
  FilterBar,
  PageHeader,
} from "./components.js";
import { Icon } from "./icons.js";
import { AnalysisView } from "./RideHistory.js";
import { STEP_DAY_EVENT } from "./stepDayEvent.js";
import { shownError } from "./storage.js";
import "./fitness.css";

const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
const ZONE_CLASS: Record<FormZone["name"], string> = {
  "Very fresh": "very-fresh",
  Fresh: "fresh",
  "Grey zone": "grey",
  Optimal: "optimal",
  "High risk": "high-risk",
};

export function FitnessView({
  library,
  rideFiles,
  refreshKey,
  startingForm,
  onStartRide,
}: {
  library: Library;
  rideFiles: RideFileStore;
  refreshKey: unknown;
  startingForm: StartingForm | null;
  onStartRide: () => void;
}) {
  const [series, setSeries] = useState<readonly FitnessDay[] | null>(null);
  const [bests, setBests] = useState<readonly RideBests[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Analysis | null>(null);

  const openRide = async (id: string) => {
    try {
      setOpen(analyseRide(await rideFiles.read(id)));
    } catch (e) {
      setError(shownError(e));
    }
  };

  useEffect(() => {
    listRides(rideFiles).then(
      (rides) => {
        indoorRideBests(rideFiles, rides).then(setBests, () => undefined);
        setSeries(
          trainingCalendar({
            rides,
            plans: library.plans,
            today: localDay(Date.now()),
            start: fitnessStart(startingForm),
          }).series,
        );
      },
      (e: unknown) => setError(shownError(e)),
    );
  }, [
    rideFiles,
    refreshKey,
    startingForm?.asOf,
    startingForm?.fitness,
    startingForm?.fatigue,
  ]);

  if (open)
    return <AnalysisView analysis={open} onBack={() => setOpen(null)} />;
  return (
    <section className="fitness">
      <PageHeader
        title="Fitness"
        tagline="See how your training is building, and when to rest."
      />
      <FitnessBody
        series={series}
        error={error}
        onStartRide={onStartRide}
        rideBests={bests}
        onOpenRide={openRide}
      />
    </section>
  );
}

export function FitnessBody({
  series,
  error,
  onStartRide,
  rideBests = [],
  onOpenRide = () => undefined,
}: {
  series: readonly FitnessDay[] | null;
  error: string | null;
  onStartRide: () => void;
  rideBests?: readonly RideBests[];
  onOpenRide?: (id: string) => void;
}) {
  const [range, setRange] = useState<FitnessRange>("6 weeks");
  const today = series && series.length > 0 ? series[series.length - 1]! : null;
  const days = series ? fitnessWindow(series, range) : [];
  const todayZone = today ? formZone(today.form) : null;
  return (
    <>
      {error ? <p role="alert">{error}</p> : null}
      {series && !today ? (
        <EmptyState
          icon={<Icon name="fitness" />}
          title="No Fitness history yet"
          actions={
            <Button variant="primary" onClick={onStartRide}>
              Pick a Workout
            </Button>
          }
        >
          Finish an Indoor Ride to see your Fitness, Fatigue and Form build up.
        </EmptyState>
      ) : null}
      {today && todayZone && series ? (
        <>
          <dl className="fitness-today">
            <Card>
              <dt>Fitness</dt>
              <dd>{today.fitness.toFixed(1)}</dd>
            </Card>
            <Card>
              <dt>Fatigue</dt>
              <dd>{today.fatigue.toFixed(1)}</dd>
            </Card>
            <Card>
              <dt>Form</dt>
              <dd>
                {signed(today.form)}{" "}
                <small
                  className={`fitness-zone-pill ${ZONE_CLASS[todayZone.name]}`}
                >
                  {todayZone.name}
                </small>
              </dd>
            </Card>
          </dl>
          {series.length < MIN_FITNESS_DAYS ? (
            <p>
              Your first Ride was only {series.length}{" "}
              {series.length === 1 ? "day" : "days"} ago. Fitness, Fatigue and
              Form need at least {MIN_FITNESS_DAYS} days of history to draw a
              chart.
            </p>
          ) : (
            <>
              <FilterBar
                label="Range"
                value={range}
                onChange={setRange}
                options={FITNESS_RANGES.map((r) => ({ value: r, label: r }))}
              />
              <FitnessChart days={days} />
            </>
          )}
          <PowerBestsCard
            bests={powerBests(
              rideBests,
              series.length < MIN_FITNESS_DAYS ? null : (days[0]?.date ?? null),
            )}
            onOpenRide={onOpenRide}
          />
        </>
      ) : null}
    </>
  );
}

function PowerBestsCard({
  bests,
  onOpenRide,
}: {
  bests: ReturnType<typeof powerBests>;
  onOpenRide: (id: string) => void;
}) {
  return (
    <Card>
      <h2>Best power</h2>
      <dl className="fitness-bests">
        {bests.map((b) => {
          const rideId = b.best?.rideId ?? "";
          return (
            <div key={b.seconds}>
              <dt>{b.label}</dt>
              <dd>
                {b.best ? (
                  <>
                    <strong>{Math.round(b.best.watts)} W</strong>{" "}
                    <button type="button" onClick={() => onOpenRide(rideId)}>
                      {localDay(b.best.startedAt)}
                    </button>
                  </>
                ) : (
                  `No ${b.label.replace(/s$/, "")} best yet`
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}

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
    const onStep = (e: Event) =>
      latestStep.current((e as CustomEvent<number>).detail);
    el?.addEventListener(STEP_DAY_EVENT, onStep);
    return () => el?.removeEventListener(STEP_DAY_EVENT, onStep);
  }, []);
  const readout = selected === null ? undefined : dayReadout(days, selected);
  const top =
    Math.max(10, ...days.map((d) => Math.max(d.fitness, d.fatigue))) * 1.1;
  const path = (pick: (d: FitnessDay) => number, y: (v: number) => number) =>
    days
      .map(
        (d, i) =>
          `${i === 0 ? "M" : "L"}${xPct(i, n).toFixed(2)} ${y(pick(d)).toFixed(2)}`,
      )
      .join(" ");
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
            <div>
              <dt>Date</dt>
              <dd>{readout.date}</dd>
            </div>
            <div>
              <dt>Load</dt>
              <dd>{readout.load.toFixed(0)}</dd>
            </div>
            <div>
              <dt>Fitness</dt>
              <dd>{readout.fitness.toFixed(1)}</dd>
            </div>
            <div>
              <dt>Fatigue</dt>
              <dd>{readout.fatigue.toFixed(1)}</dd>
            </div>
            <div>
              <dt>Form</dt>
              <dd>
                {signed(readout.form)} <small>{readout.zone}</small>
              </dd>
            </div>
          </dl>
        ) : (
          <p>
            Hover a day, or focus the chart and press left or right, to read it.
          </p>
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
          setSelected(
            Math.min(
              n - 1,
              Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n)),
            ),
          );
        }}
      >
        {selected !== null ? (
          <svg className="fitness-cursor" aria-hidden="true">
            <line
              x1={`${xPct(selected, n)}%`}
              x2={`${xPct(selected, n)}%`}
              y1="0"
              y2="100%"
            />
          </svg>
        ) : null}
        <div
          className="fitness-panel"
          role="img"
          aria-label="Fitness and Fatigue"
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={path((d) => d.fitness, lineY)} className="fitness-line" />
            <path
              d={path((d) => d.fatigue, lineY)}
              className="fitness-line fatigue"
            />
          </svg>
        </div>
        <div className="fitness-legend">
          <span className="fitness-key">▬ Fitness</span>{" "}
          <span className="fitness-key fatigue">▬ Fatigue</span>
        </div>
        <div
          className="fitness-panel fitness-form"
          role="img"
          aria-label="Form with zones"
        >
          <svg className="fitness-bands">
            {FORM_ZONES.map((z) => {
              const topPct = Math.max(0, formY(Math.min(z.to, formMax)));
              const bottomPct = Math.min(100, formY(Math.max(z.from, formMin)));
              return (
                <g
                  key={z.name}
                  className={`fitness-zone ${ZONE_CLASS[z.name]}`}
                >
                  <rect
                    x="0"
                    width="100%"
                    y={`${topPct}%`}
                    height={`${bottomPct - topPct}%`}
                  />
                  <text x="4" y={`${topPct}%`} dy="13">
                    {z.name}
                  </text>
                </g>
              );
            })}
          </svg>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path
              d={path((d) => d.form, formY)}
              className="fitness-line form"
            />
          </svg>
        </div>
        <div className="fitness-legend">Form</div>
        <div
          className="fitness-panel fitness-load"
          role="img"
          aria-label="Daily Load"
        >
          <svg className="fitness-bars">
            {days.map((d, i) => (
              <rect
                key={d.date}
                x={`${(i / n) * 100}%`}
                width={`${100 / n}%`}
                y={`${100 - (d.load / loadTop) * 100}%`}
                height={`${(d.load / loadTop) * 100}%`}
              >
                <title>{`${d.date}: Load ${d.load.toFixed(0)}`}</title>
              </rect>
            ))}
          </svg>
        </div>
      </div>
      <figcaption className="fitness-legend">
        Daily Load{" "}
        <span className="fitness-dates">
          {days[0]!.date} to {days[n - 1]!.date}
        </span>
      </figcaption>
    </figure>
  );
}
