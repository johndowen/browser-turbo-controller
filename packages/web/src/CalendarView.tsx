// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  type Analysis,
  analyseRide,
  fitnessStart,
  type Library,
  listRides,
  localDay,
  type RideFileStore,
  type RideSummary,
  type StartingForm,
  type TrainingWeek,
  trainingCalendar,
  ZONES,
} from "@turbo/core";
import { useEffect, useState } from "react";
import { EmptyCalendar } from "./calendarGuide.js";
import { dayLabel, formatDuration, weekRangeLabel } from "./format.js";
import { loadSourceText, OutdoorRidePanel } from "./OutdoorRidePanel.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { PrototypeCalendar } from "./PrototypeCalendarVariants.js";
import { useProtoVariant } from "./PrototypeVariantSwitcher.js";
import { canPlanDay } from "./planning.js";
import { NotRiddenCard, percentText, WeekPlanSummary } from "./planStatus.js";
import { AnalysisView, RideHistory } from "./RideHistory.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { SyncIntervals } from "./SyncIntervals.js";
import "./calendar.css";
import { Button, Card, Chip, FilterBar } from "./components.js";

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
const num = (v: number | null) => (v === null ? "–" : String(Math.round(v)));
const km = (m: number | null) =>
  m === null ? "–" : `${(m / 1000).toFixed(1)} km`;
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
  const [planDate, setPlanDate] = useState<string | null>(null);
  const [weekIndex, setWeekIndex] = useState(0);
  const protoVariant = useProtoVariant();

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
  const { weeks, projections, horizon } = trainingCalendar({
    rides: rides ?? [],
    plans: library.plans,
    today,
    start,
    horizonWeeks: 4,
  });
  const shownIndex = Math.min(weekIndex, Math.max(0, weeks.length - 1));
  const shownWeeks = weeks.slice(shownIndex, shownIndex + 1);
  const thisWeek = weeks[0];
  const rideCount = thisWeek?.rideCount ?? 0;
  const projectionByWeek = new Map(projections.map((p) => [p.weekStart, p]));
  if (protoVariant !== "current" && mode !== "list") {
    return (
      <PrototypeCalendar
        variant={protoVariant}
        today={today}
        ftp={library.ftp}
        weeks={weeks}
        horizon={horizon}
        projectionByWeek={projectionByWeek}
        shownIndex={shownIndex}
        setWeekIndex={setWeekIndex}
        onOpenRide={(id) => void show(id)}
        onPlan={(date) => {
          setPlanDate(date);
          setPlanKey((k) => k + 1);
        }}
        onRidePlan={onRidePlan}
        onStartRide={onStartRide}
        onShowList={() => setMode("list")}
        error={error}
        planner={
          <PlanningCalendar
            key={planKey}
            initialPickDate={planKey > 0 ? (planDate ?? today) : null}
            library={library}
            rides={rides ?? []}
            start={start}
            onRide={onRidePlan}
            onOpenSettings={onOpenSettings}
            onChange={() => setVersion((v) => v + 1)}
          />
        }
        sync={
          <SyncIntervals
            rideFiles={rideFiles}
            library={library}
            onSynced={() => setVersion((v) => v + 1)}
            onOpenSettings={onOpenSettings}
          />
        }
      />
    );
  }
  return (
    <section className="calendar">
      {listOpen ? null : (
        <>
          <ScreenHeader
            library={library}
            screen="calendar"
            title="Calendar"
            tagline="Your Rides and Planned Workouts, week by week."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  setMode("weeks");
                  setPlanDate(null);
                  setPlanKey((k) => k + 1);
                }}
              >
                Plan a Workout
              </Button>
            }
          />
          <FilterBar
            label="Calendar view"
            value={mode}
            onChange={setMode}
            options={[
              { value: "weeks", label: "Weeks" },
              { value: "list", label: "List" },
            ]}
          />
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
          <SyncIntervals
            rideFiles={rideFiles}
            library={library}
            onSynced={() => setVersion((v) => v + 1)}
            onOpenSettings={onOpenSettings}
          />
          {error ? <p role="alert">{error}</p> : null}
          <PlanningCalendar
            key={planKey}
            initialPickDate={planKey > 0 ? (planDate ?? today) : null}
            library={library}
            rides={rides ?? []}
            start={start}
            onRide={onRidePlan}
            onOpenSettings={onOpenSettings}
            onChange={() => setVersion((v) => v + 1)}
          />
          {rides && rides.length === 0 ? (
            <EmptyCalendar
              onRide={onStartRide}
              onPlan={() => {
                setPlanDate(null);
                setPlanKey((k) => k + 1);
              }}
            />
          ) : null}
          <section className="calendar-summary" aria-label="This week">
            <h3>This week</h3>
            <p className="calendar-summary__load">
              Load <b>{Math.round(thisWeek?.load ?? 0)}</b>
            </p>
            <p className="calendar-summary__facts">
              {rideCount} {rideCount === 1 ? "Ride" : "Rides"} ·{" "}
              {formatDuration(thisWeek?.durationSeconds ?? 0)}
            </p>
          </section>
          <nav className="calendar-weeknav" aria-label="Week navigation">
            <Button
              disabled={shownIndex >= weeks.length - 1}
              onClick={() => setWeekIndex(shownIndex + 1)}
            >
              Previous week
            </Button>
            <Button disabled={shownIndex === 0} onClick={() => setWeekIndex(0)}>
              This week
            </Button>
            <Button
              disabled={shownIndex === 0}
              onClick={() => setWeekIndex(shownIndex - 1)}
            >
              Next week
            </Button>
          </nav>
          {shownWeeks.map((w) => {
            const weekPlan = projectionByWeek.get(w.weekStart);
            return (
              <div className="calendar-week" key={w.weekStart}>
                <header className="calendar-week-total">
                  <b>{weekRangeLabel(w.weekStart, w.days[6]!.date)}</b>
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
                  <WeekPlanSummary week={weekPlan} projected={w.isProjected} />
                ) : null}
                {w.rideCount === 0 ? (
                  <p className="calendar-empty">No Rides this week.</p>
                ) : null}
                <div className="calendar-days">
                  {w.days.map((d) => (
                    <div
                      className={
                        d.rides.length || canPlanDay(d, today)
                          ? "calendar-day"
                          : "calendar-day calendar-day-empty"
                      }
                      key={d.date}
                    >
                      <div className="calendar-day-name">
                        {dayLabel(d.date)}
                      </div>
                      {d.status === "not ridden" ? (
                        <NotRiddenCard name={d.plan?.name ?? ""} />
                      ) : null}
                      {canPlanDay(d, today) ? (
                        <Button
                          compact
                          className="plan-add"
                          aria-label={`Plan a Workout on ${dayLabel(d.date)}`}
                          onClick={() => {
                            setPlanDate(d.date);
                            setPlanKey((k) => k + 1);
                          }}
                        >
                          Plan
                        </Button>
                      ) : null}
                      {d.rides.map((r) => (
                        <Card
                          compact
                          key={r.id}
                          onSelect={() => void show(r.id)}
                        >
                          <b>{r.name}</b>
                          {percentText(d) ? (
                            <span className="calendar-achieved">
                              {percentText(d)}
                            </span>
                          ) : null}
                          {r.outdoor ? <Chip>Outdoor</Chip> : null}
                          <PowerGraph ride={r} />
                          <dl className="card__facts">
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
                            <dd>{loadSourceText(r.loadSource)}</dd>
                          </dl>
                        </Card>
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

export function WeekFitnessValues({
  fitness,
}: {
  fitness: TrainingWeek["fitness"];
}) {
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
