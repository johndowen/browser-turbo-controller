// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup

import {
  type Analysis,
  analyseRide,
  buildCalendar,
  type CalendarWeek,
  fitnessStart,
  type Library,
  listRides,
  localDay,
  type RideFileStore,
  type RideSummary,
  type StartingForm,
  type WeekFitness,
  ZONES,
} from "@turbo/core";
import { useEffect, useState } from "react";
import {
  CalendarExplainer,
  CalendarLegend,
  EmptyCalendar,
} from "./calendarGuide.js";
import { formatDuration } from "./format.js";
import { ImportFit } from "./ImportFit.js";
import { loadSourceText, OutdoorRidePanel } from "./OutdoorRidePanel.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import {
  NotRiddenCard,
  percentText,
  planStatus,
  WeekPlanSummary,
} from "./planStatus.js";
import { AnalysisView, RideHistory } from "./RideHistory.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { SyncIntervals } from "./SyncIntervals.js";
import "./calendar.css";

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
const num = (v: number | null) => (v === null ? "–" : String(Math.round(v)));
const km = (m: number | null) =>
  m === null ? "–" : `${(m / 1000).toFixed(1)} km`;
const parseDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
const dayLabel = (key: string) =>
  parseDate(key).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const weekLabel = (w: CalendarWeek) => {
  const end = parseDate(w.days[6]!.date);
  return `${parseDate(w.weekStart).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${end.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
};

/** Calendar: completed Rides by week, newest first; choosing a card opens its Analysis. */
export function CalendarView({
  rideFiles,
  library,
  refreshKey,
  startingForm,
  onOpenSettings,
  onStartRide,
  onRidePlan,
}: {
  rideFiles: RideFileStore;
  library: Library;
  refreshKey: unknown;
  startingForm: StartingForm | null;
  onOpenSettings: () => void;
  onStartRide: () => void;
  onRidePlan?: ((plan: { name: string; text: string }) => void) | undefined;
}) {
  const [rides, setRides] = useState<RideSummary[] | null>(null);
  const [open, setOpen] = useState<{ id: string; analysis: Analysis } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<"weeks" | "list">("weeks");
  const [listOpen, setListOpen] = useState(false);
  const [planKey, setPlanKey] = useState(0);

  useEffect(() => {
    listRides(rideFiles).then(setRides, (e: unknown) =>
      setError(errorMessage(e)),
    );
  }, [rideFiles, refreshKey, version]);

  const show = async (id: string) => {
    try {
      setOpen({ id, analysis: analyseRide(await rideFiles.read(id)) });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (open) {
    const panel = open.analysis.outdoorLoad ? (
      <OutdoorRidePanel
        id={open.id}
        analysis={open.analysis}
        rideFiles={rideFiles}
        library={library}
        onChanged={() => {
          void show(open.id);
          setVersion((v) => v + 1);
        }}
        onDeleted={() => {
          setOpen(null);
          setVersion((v) => v + 1);
        }}
      />
    ) : null;
    return (
      <AnalysisView
        analysis={open.analysis}
        onBack={() => setOpen(null)}
        outdoorPanel={panel}
      />
    );
  }
  const today = localDay(Date.now());
  const start = fitnessStart(startingForm);
  const weeks = rides
    ? buildCalendar(
        rides,
        today,
        start,
        library.plans.map((p) => p.date),
      )
    : [];
  const { links, projections } = planStatus(
    library.plans,
    rides ?? [],
    today,
    start,
  );
  return (
    <section className="calendar">
      {listOpen ? null : (
        <>
          <ScreenHeader library={library} screen="calendar" title="Calendar" />
          <fieldset className="calendar-toggle" aria-label="Calendar view">
            {(["weeks", "list"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === "weeks" ? "Weeks" : "List"}
              </button>
            ))}
          </fieldset>
          <CalendarExplainer />
          <CalendarLegend />
        </>
      )}
      {mode === "list" ? (
        <RideHistory
          rideFiles={rideFiles}
          library={library}
          refreshKey={`${String(refreshKey)}:${version}`}
          onStartRide={onStartRide}
          onOpenChange={setListOpen}
        />
      ) : (
        <>
          <ImportFit
            rideFiles={rideFiles}
            library={library}
            onImported={() => setVersion((v) => v + 1)}
            onError={setError}
          />
          <SyncIntervals
            rideFiles={rideFiles}
            library={library}
            onSynced={() => setVersion((v) => v + 1)}
            onOpenSettings={onOpenSettings}
          />
          {error ? <p role="alert">{error}</p> : null}
          <PlanningCalendar
            key={planKey}
            initialPickDate={planKey > 0 ? today : null}
            library={library}
            rides={rides ?? []}
            start={start}
            onRide={onRidePlan}
            onChange={() => setVersion((v) => v + 1)}
          />
          {rides && rides.length === 0 ? (
            <EmptyCalendar
              onRide={onStartRide}
              onPlan={() => setPlanKey((k) => k + 1)}
            />
          ) : null}
          {weeks.map((w) => {
            const weekPlan = projections.get(w.weekStart);
            return (
              <div className="calendar-week" key={w.weekStart}>
                <header className="calendar-week-total">
                  <b>{weekLabel(w)}</b>
                  <span>{formatDuration(w.durationSeconds)}</span>
                  <span>
                    {w.rideCount > 0 && w.distanceMeters === 0
                      ? "–"
                      : km(w.distanceMeters)}
                  </span>
                  <span>Load {Math.round(w.load)}</span>
                  <WeekFitnessValues fitness={w.fitness} />
                </header>
                {weekPlan && weekPlan.plannedLoad > 0 ? (
                  <WeekPlanSummary week={weekPlan} today={today} />
                ) : null}
                {w.rideCount === 0 ? (
                  <p className="calendar-empty">No Rides this week.</p>
                ) : null}
                <div className="calendar-days">
                  {w.days.map((d) => (
                    <div
                      className={
                        d.rides.length
                          ? "calendar-day"
                          : "calendar-day calendar-day-empty"
                      }
                      key={d.date}
                    >
                      <div className="calendar-day-name">
                        {dayLabel(d.date)}
                      </div>
                      {links.get(d.date)?.status === "not ridden" ? (
                        <NotRiddenCard
                          name={links.get(d.date)?.plan.name ?? ""}
                        />
                      ) : null}
                      {d.rides.map((r) => (
                        <button
                          type="button"
                          className="calendar-card"
                          key={r.id}
                          onClick={() => void show(r.id)}
                        >
                          <b>{r.name}</b>
                          {percentText(links.get(d.date)) ? (
                            <span className="calendar-achieved">
                              {percentText(links.get(d.date))}
                            </span>
                          ) : null}
                          {r.outdoor ? (
                            <span className="calendar-outdoor">Outdoor</span>
                          ) : null}
                          <PowerGraph ride={r} />
                          <dl>
                            <dt>Time</dt>
                            <dd>{formatDuration(r.durationSeconds)}</dd>
                            <dt>Distance</dt>
                            <dd>{km(r.distanceMeters)}</dd>
                            <dt>Avg power</dt>
                            <dd>
                              {r.averagePower === null
                                ? "–"
                                : `${num(r.averagePower)} W`}
                            </dd>
                            <dt>Avg HR</dt>
                            <dd>
                              {r.averageHeartRate === null
                                ? "–"
                                : `${num(r.averageHeartRate)} bpm`}
                            </dd>
                            <dt>Load</dt>
                            <dd>
                              {r.loadSource === "none" ? "–" : num(r.load)}
                            </dd>
                            <dt>Load source</dt>
                            <dd>
                              {r.outdoor
                                ? loadSourceText(r.loadSource)
                                : "from power"}
                            </dd>
                          </dl>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

const oneDecimal = (v: number) => v.toFixed(1);
const signed = (v: number) => `${v > 0 ? "+" : ""}${oneDecimal(v)}`;

/** End-of-week Fitness, Fatigue, Form and Ramp; nothing for a week without history. */
function WeekFitnessValues({ fitness }: { fitness: WeekFitness | null }) {
  if (!fitness) return null;
  return (
    <span className="calendar-week-fitness">
      <span>Fitness {oneDecimal(fitness.fitness)}</span>
      <span>Fatigue {oneDecimal(fitness.fatigue)}</span>
      <span>Form {signed(fitness.form)}</span>
      <span>Ramp {signed(fitness.ramp)}</span>
    </span>
  );
}

/** Small bar graph of power, each bar coloured by its Zone. */
function PowerGraph({ ride }: { ride: RideSummary }) {
  const slices = ride.powerGraph;
  if (slices.length === 0) return null;
  const top = Math.max(100, ...slices.map((s) => s.percentOfFtp));
  const w = 100 / slices.length;
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="calendar-graph"
      role="img"
      aria-label="Power over the Ride, coloured by Zone"
    >
      {slices.map((s, i) => {
        const h = (s.percentOfFtp / top) * 24;
        return (
          <rect
            key={i}
            x={i * w}
            y={24 - h}
            width={w + 0.05}
            height={h}
            fill={ZONES[s.zone]!.colour}
          />
        );
      })}
    </svg>
  );
}
