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
import { DayMenu } from "./DayMenu.js";
import { deleteRideWithApproval } from "./deleteRide.js";
import { dayLabel, formatDuration, weekRangeLabel } from "./format.js";
import { loadSourceText, OutdoorRidePanel } from "./OutdoorRidePanel.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { canPlanDay } from "./planning.js";
import { NotRiddenCard, percentText, WeekPlanSummary } from "./planStatus.js";
import { AnalysisView, RideHistory } from "./RideHistory.js";
import { RideMenu } from "./RideMenu.js";
import { useRideActions } from "./rideActions.js";
import { rideListCache } from "./rideListStorage.js";
import { SyncIntervals } from "./SyncIntervals.js";
import { shownError } from "./storage.js";
import { WeeksScroller } from "./WeeksScroller.js";
import "./calendar.css";
import { Button, Card, Chip, FilterBar, PageHeader } from "./components.js";

const NARROW_QUERY = "(max-width: 800px)";
const num = (v: number | null) => (v === null ? "–" : String(Math.round(v)));
const km = (m: number | null) =>
  m === null ? "–" : `${(m / 1000).toFixed(1)} km`;
export function CalendarView({
  rideFiles,
  library,
  refreshKey,
  startingForm,
  startInList,
  onOpenSettings,
  onStartRide,
  onRidePlan,
  narrow: narrowProp,
  today: todayProp,
  initialRides,
}: {
  rideFiles: RideFileStore;
  library: Library;
  refreshKey: unknown;
  startingForm: StartingForm | null;
  startInList?: boolean | undefined;
  onOpenSettings: () => void;
  onStartRide: () => void;
  onRidePlan?: ((plan: { name: string; text: string }) => void) | undefined;
  narrow?: boolean | undefined;
  today?: string | undefined;
  initialRides?: RideSummary[] | undefined;
}) {
  const [rides, setRides] = useState<RideSummary[] | null>(
    initialRides ?? null,
  );
  const [narrowMedia, setNarrowMedia] = useState(() =>
    typeof window === "undefined"
      ? false
      : (window.matchMedia?.(NARROW_QUERY).matches ?? false),
  );
  useEffect(() => {
    const query = window.matchMedia?.(NARROW_QUERY);
    if (!query) return;
    const update = () => setNarrowMedia(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const narrow = narrowProp ?? narrowMedia;
  const [open, setOpen] = useState<{ id: string; analysis: Analysis } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<"weeks" | "list">(
    startInList ? "list" : "weeks",
  );
  const [listOpen, setListOpen] = useState(false);
  const [planKey, setPlanKey] = useState(0);
  const [planDate, setPlanDate] = useState<string | null>(null);

  useEffect(() => {
    listRides(rideFiles, rideListCache).then(setRides, (e: unknown) =>
      setError(shownError(e)),
    );
  }, [rideFiles, refreshKey, version]);

  const [menuRide, setMenuRide] = useState<string | null>(null);
  const actionsFor = useRideActions(rideFiles, library, setError);
  const show = async (id: string) => {
    try {
      setOpen({ id, analysis: analyseRide(await rideFiles.read(id)) });
    } catch (e) {
      setError(shownError(e));
    }
  };

  const remove = async (ride: RideSummary) => {
    try {
      const note = await deleteRideWithApproval(
        ride,
        rideFiles,
        library.intervalsCredentials !== null,
      );
      if (note === null) return;
      setRides((list) => list?.filter((r) => r.id !== ride.id) ?? null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(shownError(e));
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
        rideId={open.id}
        onBack={() => setOpen(null)}
        outdoorPanel={panel}
      />
    );
  }
  const today = todayProp ?? localDay(Date.now());
  const start = fitnessStart(startingForm);
  const { weeks, projections } = trainingCalendar({
    rides: rides ?? [],
    plans: library.plans,
    today,
    start,
  });
  const thisWeek = weeks[0];
  const rideCount = thisWeek?.rideCount ?? 0;
  const projectionByWeek = new Map(projections.map((p) => [p.weekStart, p]));
  return (
    <section className="calendar">
      {listOpen ? null : (
        <>
          <PageHeader
            title="Calendar"
            tagline="Your Rides and Planned Workouts, week by week."
            trailing={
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
          onChanged={() => setVersion((v) => v + 1)}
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
          <WeeksScroller
            weeks={weeks}
            renderWeek={(w) => {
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
                    <WeekPlanSummary
                      week={weekPlan}
                      projected={w.isProjected}
                    />
                  ) : null}
                  {w.rideCount === 0 ? (
                    <p className="calendar-empty">No Rides this week.</p>
                  ) : null}
                  <div className="calendar-days">
                    {(narrow
                      ? w.days.filter((d) => d.date <= today).reverse()
                      : w.days
                    ).map((d) => (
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
                        <DayMenu
                          label={dayLabel(d.date)}
                          canPlan={canPlanDay(d, today)}
                          onPlan={() => {
                            setPlanDate(d.date);
                            setPlanKey((k) => k + 1);
                          }}
                          rideFiles={rideFiles}
                          library={library}
                          onImported={() => setVersion((v) => v + 1)}
                          onError={(m) => setError(m)}
                        />
                        {(narrow
                          ? [...d.rides].sort(
                              (a, b) => b.startedAt - a.startedAt,
                            )
                          : d.rides
                        ).map((r) => {
                          const { actions, message } = actionsFor(
                            r,
                            () => void show(r.id),
                            () => void remove(r),
                          );
                          return (
                            <RideMenu
                              key={r.id}
                              ride={r}
                              open={menuRide === r.id}
                              onOpenChange={(o) => setMenuRide(o ? r.id : null)}
                              actions={actions}
                              message={message}
                              card={(openMenu) => (
                                <Card compact onSelect={openMenu}>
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
                                      {r.loadSource === "none"
                                        ? "–"
                                        : num(r.load)}
                                    </dd>
                                    <dt>Load source</dt>
                                    <dd>{loadSourceText(r.loadSource)}</dd>
                                  </dl>
                                </Card>
                              )}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }}
          />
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
