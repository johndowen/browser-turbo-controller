// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  estimatePlanLoad,
  type FileImport,
  type FitnessDay,
  fitnessStart,
  importedServerId,
  isOutdoorRideId,
  type Library,
  localDay,
  mainZone,
  type PlannedWorkout,
  parseWorkout,
  peakRides,
  planWorkout,
  type RideBests,
  type RideBlock,
  type RideSummary,
  type StartingForm,
  type StoredWorkout,
  type TrainingWeek,
  trainingCalendar,
  ZONES,
  zoneOf,
} from "@turbo/core";
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { riderSettings, useRiderSettings } from "./accountSettings.js";
import { CalendarSync, calendarSyncState } from "./CalendarSync.js";
import { CardRouteMap, RouteShape } from "./CardRouteMap.js";
import { EmptyCalendar } from "./calendarGuide.js";
import type { CalendarListShown, CalendarRange } from "./calendarRange.js";
import { WEEK_CHUNK } from "./calendarWindow.js";
import { DayMenu, ImportResults, UploadFit } from "./DayMenu.js";
import { deleteRideWithApproval } from "./deleteRide.js";
import { accountForecastDays } from "./FitnessView.js";
import { FtpTestMark } from "./FtpTestMark.js";
import {
  cardRideName,
  comingWeekLabel,
  dayLabel,
  formatDuration,
  weekRangeLabel,
} from "./format.js";
import { readGoal, testWorkouts } from "./ftpGoal.js";
import { GoalWeekLabel } from "./GoalWeekLabel.js";
import { OutdoorRidePanel } from "./OutdoorRidePanel.js";
import { type OpenedRide, openRide } from "./openAccountRide.js";
import { PlannedWorkoutCard, planLoadText } from "./PlannedWorkoutCard.js";
import {
  PlanningCalendar,
  accountProjected as projectFromAccountDays,
} from "./PlanningCalendar.js";
import { placePeakRides } from "./placePeakRides.js";
import { canPlanDay, planDuration } from "./planning.js";
import { NotRiddenCard, percentText, WeekPlanLoads } from "./planStatus.js";
import { AnalysisView, RideHistory } from "./RideHistory.js";
import { RideMenu } from "./RideMenu.js";
import { km, RideNumbers } from "./RideNumbers.js";
import { useRideActions } from "./rideActions.js";
import {
  type AccountRideAnswer,
  retryRideThroughRides,
  retryWaitingRides,
  WAITING_SENT_WORDS,
} from "./ridesSync.js";
import { SyncDot, syncChipText } from "./SyncDot.js";
import { shownError } from "./storage.js";
import { getSyncStatuses, subscribeSyncStatus, syncNow } from "./syncStatus.js";
import { TodaySuggestions } from "./TodaySuggestions.js";
import { WeeksScroller } from "./WeeksScroller.js";
import type { RideCommands, WaitingRides } from "./waitingRides.js";
import "./calendar.css";
import { peakReach, type RideSyncState, type SeasonPlan } from "@turbo/core";
import { PLAN_NOT_REMOVED, PLAN_NOT_SAVED } from "./accountPlans.js";
import { CalendarMenu } from "./CalendarMenu.js";
import { Button, Card, Chip, FilterBar } from "./components.js";
import { AccountContext, ScreenHeader } from "./ScreenHeader.js";

const NARROW_QUERY = "(max-width: 800px)";
export function CalendarView({
  waiting,
  commands,
  library,
  refreshKey,
  startingForm,
  startInList,
  justFinishedId,
  onOpenSettings,
  onOpenConnections,
  onStartRide,
  onRidePlan,
  narrow: narrowProp,
  today: todayProp,
  initialRides,
  accountRange,
  accountList,
  onRetryList,
  waitingIds,
  waitingDeletions,
  syncStates,
  canRetry,
  downloadRide,
  loadRide,
  loadRideBests,
  offlineNote,
  plansNote,
  accountWorkouts,
  accountFitness,
  seasonPlan,
  peakOfferDeclined,
  onPeakOfferDecline,
  weakZone,
}: {
  peakOfferDeclined?: boolean | undefined;
  onPeakOfferDecline?: (() => Promise<void>) | undefined;
  seasonPlan?: SeasonPlan | null | undefined;
  weakZone?: string | undefined;
  accountFitness?: { days: readonly FitnessDay[] | undefined } | undefined;
  accountWorkouts?: readonly StoredWorkout[] | undefined;
  waiting: WaitingRides;
  commands: RideCommands;
  library: Library;
  refreshKey: unknown;
  startingForm: StartingForm | null;
  startInList?: boolean | undefined;
  justFinishedId?: string | undefined;
  onOpenSettings: () => void;
  onOpenConnections?: (() => void) | undefined;
  onStartRide: () => void;
  onRidePlan?:
    | ((plan: {
        name: string;
        text: string;
        rebuilt?: boolean;
        smoothed?: readonly {
          readonly seconds: number;
          readonly text: string;
        }[];
      }) => void)
    | undefined;
  narrow?: boolean | undefined;
  today?: string | undefined;
  initialRides?: RideSummary[] | undefined;
  accountRange?: CalendarRange | undefined;
  accountList?: CalendarListShown | undefined;
  onRetryList?: (() => void) | undefined;
  waitingIds?: ReadonlySet<string> | undefined;
  waitingDeletions?: number | undefined;
  syncStates?: ReadonlyMap<string, RideSyncState> | undefined;
  canRetry?: boolean | undefined;
  downloadRide?: ((id: string) => Promise<string[] | null>) | undefined;
  loadRide?: ((id: string) => Promise<AccountRideAnswer>) | undefined;
  loadRideBests?: (() => Promise<readonly RideBests[] | null>) | undefined;
  offlineNote?: string | null | undefined;
  plansNote?: string | null | undefined;
}) {
  const [localRides, setRides] = useState<RideSummary[] | null>(
    initialRides ?? null,
  );
  const accountIds = new Set(accountRange?.rides.map((r) => r.id));
  const waitingCount = waitingIds?.size ?? 0;
  const waitingDeleted = waitingDeletions ?? 0;
  const notes: string[] = [];
  if (waitingCount === 1)
    notes.push(
      "1 Ride is waiting to upload. It is sent when you open or refresh the app, or press Try again.",
    );
  else if (waitingCount > 1)
    notes.push(
      `${waitingCount} Rides are waiting to upload. ${WAITING_SENT_WORDS}`,
    );
  if (waitingDeleted === 1)
    notes.push(
      "1 deletion is waiting to reach your account. It is sent when you open or refresh the app, or press Try again.",
    );
  else if (waitingDeleted > 1)
    notes.push(
      `${waitingDeleted} deletions are waiting to reach your account. ${WAITING_SENT_WORDS}`,
    );
  const waitingNote = notes.length > 0 ? notes.join(" ") : null;
  const [retrying, setRetrying] = useState(false);
  const [retryFailure, setRetryFailure] = useState<string | null>(null);
  const retryingRef = useRef(false);
  const tryAgain = () => {
    if (retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    setRetryFailure(null);
    void retryWaitingRides().then((outcome) => {
      retryingRef.current = false;
      setRetrying(false);
      setRetryFailure(outcome.ok ? null : outcome.reason);
    });
  };
  const wire = (id: string) =>
    isOutdoorRideId(id) ? importedServerId(id) : id;
  const isWaiting = (id: string) =>
    (waitingIds?.has(id) === true || waitingIds?.has(wire(id)) === true) &&
    !accountIds.has(wire(id));
  const syncStateOf = (id: string): RideSyncState | null => {
    const known = syncStates?.get(id);
    if (known) return known;
    if (isWaiting(id)) return { kind: "waiting" };
    if (accountIds.has(wire(id))) return { kind: "saved" };
    return null;
  };
  const phoneStateWords = (id: string) => {
    const state = syncStateOf(id);
    return state && (state.kind === "waiting" || state.kind === "refused")
      ? ` · ${syncChipText(state)}`
      : "";
  };
  const syncDot = (id: string) => {
    const state = syncStateOf(id);
    return state ? <SyncDot state={state} /> : null;
  };
  const keptLocal = (id: string) => {
    if (accountIds.has(wire(id))) return false;
    if (isWaiting(id)) return true;
    return syncStates?.get(id)?.kind === "refused";
  };
  const rides: RideSummary[] | null = accountRange
    ? [
        ...accountRange.rides,
        ...(localRides ?? []).filter((r) => keptLocal(r.id)),
      ]
    : localRides;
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
  const weeksShown = useRef(WEEK_CHUNK);
  const rememberWeeksShown = useCallback((n: number) => {
    weeksShown.current = n;
  }, []);
  const [open, setOpen] = useState<(OpenedRide & { id: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listLoading = (
    <p role="status" className="calendar-loading">
      Loading your Rides…
    </p>
  );
  const listFailed = (
    <div role="alert">
      <p>The Calendar can't load right now.</p>
      <Button onClick={() => onRetryList?.()}>Try again</Button>
    </div>
  );
  const [retryPlan, setRetryPlan] = useState<(() => void) | null>(null);
  const failedPlanDate = useRef<string | null>(null);
  const clearPlanFailure = (date: string) => {
    if (failedPlanDate.current !== date) return;
    failedPlanDate.current = null;
    setError((e) => (e === PLAN_NOT_SAVED ? null : e));
    setRetryPlan(null);
  };
  const [version, setVersion] = useState(0);
  const [importResults, setImportResults] = useState<
    ReadonlyMap<string, FileImport[]>
  >(new Map());
  const [fitResults, setFitResults] = useState<FileImport[] | null>(null);
  const [placing, setPlacing] = useState(false);
  const ftp = riderSettings(library, {}).ftp;
  const [mode, setMode] = useState<"weeks" | "list">(
    startInList ? "list" : "weeks",
  );
  const [listOpen, setListOpen] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => {
    if (menuRef.current) menuRef.current.open = false;
  };
  const [planKey, setPlanKey] = useState(0);
  const [planNote, setPlanNote] = useState<string | null>(null);
  const [planDate, setPlanDate] = useState<string | null>(null);
  const notePlanChange = (date: string, message: string) => {
    clearPlanFailure(date);
    setPlanNote(message);
  };

  const account = useContext(AccountContext);
  const statuses = useSyncExternalStore(
    subscribeSyncStatus,
    getSyncStatuses,
    getSyncStatuses,
  );
  const syncState = calendarSyncState(statuses);
  const syncedAt = syncState.phase === "synced" ? syncState.at : 0;
  useEffect(() => {
    waiting.list().then(setRides, (e: unknown) => setError(shownError(e)));
  }, [waiting, refreshKey, version, syncedAt]);

  const justFinishedShown =
    justFinishedId !== undefined && rides?.some((r) => r.id === justFinishedId);
  useEffect(() => {
    if (!justFinishedShown) return;
    document
      .querySelector("[data-just-finished]")
      ?.scrollIntoView?.({ block: "center" });
  }, [justFinishedShown, mode]);

  const [menuRide, setMenuRide] = useState<string | null>(null);
  const actionsFor = useRideActions(
    waiting,
    library,
    setError,
    downloadRide,
    onRidePlan
      ? {
          onRide: onRidePlan,
          inAccount: (id) =>
            accountRange?.rides.some((r) => r.id === id) ?? false,
          ftp,
        }
      : undefined,
  );
  const show = async (id: string) => {
    try {
      setOpen({
        id,
        ...(await openRide(waiting, id, loadRide, accountIds.has(id))),
      });
    } catch (e) {
      setError(shownError(e));
    }
  };

  const remove = async (ride: RideSummary) => {
    try {
      const note = await deleteRideWithApproval(
        ride,
        commands.deleteRide,
        library.intervalsCredentials !== null,
      );
      if (note === null) return;
      setRides((list) => list?.filter((r) => r.id !== ride.id) ?? null);
      setOpen((o) => (o?.id === ride.id ? null : o));
      setVersion((v) => v + 1);
    } catch (e) {
      setError(shownError(e));
    }
  };

  if (open) {
    const openRideSummary = rides?.find((r) => r.id === open.id);
    let pageMenu: ReactNode = null;
    if (openRideSummary) {
      const { actions, message } = actionsFor(
        openRideSummary,
        () => undefined,
        () => void remove(openRideSummary),
        canRetry && syncStates?.get(openRideSummary.id)?.kind === "refused"
          ? () => void retryRideThroughRides(openRideSummary.id)
          : undefined,
      );
      pageMenu = (
        <RideMenu
          ride={openRideSummary}
          card={() => null}
          open={menuRide === openRideSummary.id}
          onOpenChange={(o) => setMenuRide(o ? openRideSummary.id : null)}
          actions={actions
            .filter((a) => a.key !== "open")
            .map((a) =>
              a.key === "delete" ? { ...a, label: "Delete this Ride…" } : a,
            )}
          message={message}
        />
      );
    }
    const panel = open.analysis.outdoorLoad ? (
      <OutdoorRidePanel
        id={open.id}
        analysis={open.analysis}
        commands={commands}
        library={library}
        onChanged={() => {
          void show(open.id);
          setVersion((v) => v + 1);
        }}
      />
    ) : null;
    return (
      <AnalysisView
        analysis={open.analysis}
        rideId={open.id}
        noPower={open.noPower}
        syncState={syncStates?.get(open.id)}
        onAccount={accountIds.has(open.id)}
        onBack={() => setOpen(null)}
        outdoorPanel={panel}
        menu={pageMenu}
        ride={openRideSummary}
      />
    );
  }
  const today = todayProp ?? localDay(Date.now());
  const start = fitnessStart(startingForm);
  const riderSettingsNow = riderSettings(library, {});
  const sourcePlans = (
    accountRange ? [...accountRange.plans] : library.plans
  ).map((p) =>
    ftp === null
      ? p
      : {
          ...p,
          load:
            estimatePlanLoad(
              p.text,
              ftp,
              riderSettingsNow.thresholdHeartRate ?? null,
            ) ?? p.load,
        },
  );
  const goal = readGoal();
  const testDates = goal ? testWorkouts(goal).map((t) => t.date) : [];
  const testDays = new Set(testDates);
  const lastTestDay = [...testDates].sort().pop();
  const { weeks, coming, projections } = trainingCalendar({
    rides: rides ?? [],
    plans: sourcePlans,
    today,
    start,
    ...(lastTestDay ? { comingThrough: lastTestDay } : {}),
  });
  const savedPlans = accountRange ? accountRange.plans : library.plans;
  const savedProjections = trainingCalendar({
    rides: rides ?? [],
    plans: savedPlans,
    today,
    start,
    ...(lastTestDay ? { comingThrough: lastTestDay } : {}),
  }).projections;
  const comingFitness = new Map<string, number>();
  if (accountFitness?.days && accountFitness.days.length > 0 && coming.length) {
    const sundays = coming.map((w) => w.days[6]?.date ?? w.weekStart);
    const forecast = accountForecastDays(
      accountFitness.days,
      savedPlans,
      today,
      [...sundays].sort().pop() ?? today,
    );
    for (const d of forecast) comingFitness.set(d.date, d.fitness);
  }
  const comingWeekFitness = (
    w: { weekStart: string; days: readonly { date: string }[] },
    hasProjection: boolean,
  ): number | undefined => {
    const sunday = w.days[6]?.date ?? w.weekStart;
    const loadUnknown = (p: { load: number | null; date: string }) =>
      p.load === null && p.date >= today && p.date <= sunday;
    if (sourcePlans.some(loadUnknown) || savedPlans.some(loadUnknown)) {
      return undefined;
    }
    if (accountFitness) return comingFitness.get(w.days[6]?.date ?? "");
    if (!hasProjection) return undefined;
    return savedProjections.find((p) => p.weekStart === w.weekStart)?.projected
      ?.fitness;
  };
  const comingSeconds = (w: {
    days: readonly { plan: PlannedWorkout | null }[];
  }) =>
    w.days.reduce(
      (sum, d) =>
        sum +
        (d.plan
          ? (planDuration(
              d.plan,
              riderSettingsNow.thresholdHeartRate ?? null,
            ) ?? 0)
          : 0),
      0,
    );
  const comingStarts = new Set(coming.map((w) => w.weekStart));
  const projectionByWeek = new Map(projections.map((p) => [p.weekStart, p]));
  const accountLatest = accountFitness?.days
    ? latestOnOrBefore(accountFitness.days, today)
    : undefined;
  const plannedDays = sourcePlans;
  const riddenDays = new Set((rides ?? []).map((r) => localDay(r.startedAt)));
  const firstFuturePlan = sourcePlans
    .map((p) => p.date)
    .filter((d) => d >= today && !riddenDays.has(d))
    .sort()[0];
  const reach = accountLatest
    ? peakReach({
        from: accountLatest,
        plan: seasonPlan ?? null,
        planned: plannedDays,
      })
    : null;
  let peakOfferAction: ReactNode = null;
  if (readGoal() !== null) {
    peakOfferAction = " Your FTP target fills the coming days.";
  } else if (onPeakOfferDecline) {
    peakOfferAction = (
      <>
        {ftp !== null && accountLatest && reach ? (
          <>
            {" "}
            <Button
              compact
              disabled={placing}
              aria-busy={placing}
              onClick={() => {
                setPlacing(true);
                void placePeakRides(
                  library,
                  peakRides({
                    from: accountLatest,
                    planned: plannedDays,
                    peak: { date: reach.date, target: reach.target },
                    ftp,
                  }),
                )
                  .catch(() => 0)
                  .then(() => {
                    setPlacing(false);
                    setVersion((v) => v + 1);
                  });
              }}
            >
              Plan the rides
            </Button>
          </>
        ) : null}{" "}
        <Button
          compact
          onClick={() => void onPeakOfferDecline().catch(() => undefined)}
        >
          Not now
        </Button>
      </>
    );
  }
  const peakLine =
    reach && reach.fitness < reach.target && peakOfferDeclined !== true ? (
      <p className="calendar-peak-reach">
        Behind for {reach.name}: your Planned Workouts reach Fitness{" "}
        {reach.fitness.toFixed(1)} of {reach.target} by {dayLabel(reach.date)}
        {reach.target > reach.safe
          ? `; at most ${reach.safe.toFixed(1)} can be reached safely.`
          : "."}
        {peakOfferAction}
      </p>
    ) : null;
  return (
    <section className="calendar">
      {listOpen ? null : (
        <>
          <ScreenHeader
            title="Calendar"
            account={!narrow}
            action={
              <CalendarMenu menuRef={menuRef}>
                <CalendarSync
                  signedIn={account.who !== null}
                  state={syncState}
                  onSync={syncNow}
                />
                <Button
                  onClick={() => {
                    setMode("weeks");
                    setPlanDate(null);
                    setPlanNote(null);
                    setPlanKey((k) => k + 1);
                    closeMenu();
                  }}
                >
                  Plan a Workout
                </Button>
                <UploadFit
                  commands={commands}
                  library={library}
                  onClose={closeMenu}
                  onImported={() => setVersion((v) => v + 1)}
                  onResult={setFitResults}
                  onError={(m) => setError(m)}
                />
                <FilterBar
                  label="Calendar view"
                  value={mode}
                  onChange={(m) => {
                    setMode(m);
                    closeMenu();
                  }}
                  options={[
                    { value: "weeks", label: "Weeks" },
                    { value: "list", label: "List" },
                  ]}
                />
              </CalendarMenu>
            }
          />
          {fitResults ? (
            <ImportResults label="FIT files" result={fitResults} />
          ) : null}
          {offlineNote ? <p role="status">{offlineNote}</p> : null}
          {plansNote ? <p role="status">{plansNote}</p> : null}
          {waitingNote ? (
            <p role="status">
              {waitingNote}{" "}
              <Button
                compact
                onClick={tryAgain}
                disabled={retrying}
                aria-busy={retrying}
              >
                Try again
              </Button>
              {retrying ? " Sending the waiting Rides…" : null}
              {!retrying && retryFailure ? ` ${retryFailure}` : null}
            </p>
          ) : null}
        </>
      )}
      {mode === "list" && accountList === "loading" ? (
        listLoading
      ) : mode === "list" && accountList === "failed" ? (
        listFailed
      ) : mode === "list" ? (
        <RideHistory
          waiting={waiting}
          commands={commands}
          library={library}
          refreshKey={`${String(refreshKey)}:${version}`}
          onStartRide={onStartRide}
          onOpenChange={setListOpen}
          accountRange={accountRange}
          heldRides={(rides ?? []).filter((r) => !accountIds.has(r.id))}
          syncStates={syncStates}
          downloadRide={downloadRide}
          onRidePlan={onRidePlan}
          loadRide={loadRide}
          loadRideBests={loadRideBests}
          onChanged={() => setVersion((v) => v + 1)}
        />
      ) : (
        <>
          {error ? <p role="alert">{error}</p> : null}
          {retryPlan &&
          (error === PLAN_NOT_SAVED || error === PLAN_NOT_REMOVED) ? (
            <Button onClick={retryPlan}>Try again</Button>
          ) : null}
          {planNote ? <p role="status">{planNote}</p> : null}
          {library.plans.some((p) => p.load === null) ? (
            <p className="plan-muted" role="note">
              Your FTP is not set, so Planned Workouts have no Load and no
              percent achieved yet. Set your FTP in Settings to see them.{" "}
              <Button onClick={onOpenSettings}>Set FTP in Settings</Button>
            </p>
          ) : null}
          <PlanningCalendar
            key={planKey}
            today={today}
            initialPickDate={planKey > 0 ? (planDate ?? today) : null}
            library={library}
            {...(accountWorkouts ? { accountWorkouts } : {})}
            onChange={() => setVersion((v) => v + 1)}
          />
          {rides?.length === 0 ? (
            <EmptyCalendar
              onRide={onStartRide}
              onPlan={() => {
                setPlanDate(null);
                setPlanNote(null);
                setPlanKey((k) => k + 1);
              }}
            />
          ) : null}
          {rides && !savedPlans.some((p) => p.date === today) ? (
            <TodaySuggestions
              today={today}
              rides={rides}
              library={library}
              startingForm={startingForm}
              accountForm={
                accountFitness?.days
                  ? latestOnOrBefore(accountFitness.days, today)?.form
                  : undefined
              }
              seasonPlan={seasonPlan}
              weakZone={weakZone}
              accountWorkouts={accountWorkouts}
              onRide={onRidePlan}
            />
          ) : null}
          {peakLine}
          {(rides === null && !error) || accountList === "loading" ? (
            listLoading
          ) : accountList === "failed" ? (
            listFailed
          ) : (
            <WeeksScroller
              weeks={weeks}
              coming={coming}
              current={null}
              initialShown={weeksShown.current}
              onShownChange={rememberWeeksShown}
              renderWeek={(w) => {
                const weekPlan = projectionByWeek.get(w.weekStart);
                const account = accountRange?.weeks?.find(
                  (a) => a.weekStart === w.weekStart,
                );
                const shownDuration =
                  account?.durationSeconds ?? w.durationSeconds;
                const shownDistance =
                  account?.distanceMeters ?? w.distanceMeters;
                const shownRideCount = account?.rideCount ?? w.rideCount;
                const shownLoad = account?.load ?? w.load;
                const shownPlan =
                  weekPlan && account
                    ? {
                        ...weekPlan,
                        plannedLoad: account.plannedLoad,
                        riddenLoad: account.riddenLoad,
                      }
                    : weekPlan;
                const shownFitness = accountFitness
                  ? accountClosing(accountFitness.days, w, today)
                  : w.fitness;
                const pending =
                  accountFitness !== undefined && !accountFitness.days;
                const planProjected =
                  !accountFitness &&
                  !w.fitness &&
                  weekPlan &&
                  weekPlan.plannedLoad > 0
                    ? weekPlan.projected
                    : undefined;
                const accountProjected =
                  firstFuturePlan !== undefined &&
                  firstFuturePlan <= (w.days[6]?.date ?? w.weekStart)
                    ? (account?.projected ??
                      (accountFitness?.days && !accountRange?.weeks
                        ? (projectFromAccountDays(
                            accountFitness.days,
                            plannedDays,
                            w.weekStart,
                          ) ?? undefined)
                        : undefined))
                    : undefined;
                const shownProjected = accountProjected ?? planProjected;
                const weekEnd = w.days[6]?.date ?? w.weekStart;
                const thisWeekFigures = (): string => {
                  const left = w.days.reduce(
                    (sum, d) =>
                      d.plan && d.status === "planned" && d.date >= today
                        ? sum + (d.plan.load ?? 0)
                        : sum,
                    0,
                  );
                  const unknown = (p: { load: number | null; date: string }) =>
                    p.load === null && p.date >= today && p.date <= weekEnd;
                  const forecast =
                    accountFitness?.days && accountFitness.days.length > 0
                      ? accountForecastDays(
                          accountFitness.days,
                          savedPlans,
                          today,
                          weekEnd,
                        ).find((d) => d.date === weekEnd)?.fitness
                      : undefined;
                  const fit =
                    sourcePlans.some(unknown) || savedPlans.some(unknown)
                      ? undefined
                      : (forecast ?? shownProjected?.fitness);
                  const riddenSoFar = shownPlan?.riddenLoad ?? shownLoad;
                  return [
                    formatDuration(shownDuration),
                    ...(pending
                      ? []
                      : [
                          left > 0
                            ? `Load ${Math.round(riddenSoFar)} of ${Math.round(riddenSoFar + left)}`
                            : `Load ${Math.round(shownLoad)}`,
                        ]),
                    ...(fit !== undefined && !pending
                      ? [`Fitness ${Math.round(fit)}`]
                      : []),
                  ].join(" · ");
                };
                return (
                  <div
                    className={weekClassName(
                      narrow,
                      comingStarts.has(w.weekStart),
                    )}
                    data-week-start={w.weekStart}
                    key={w.weekStart}
                  >
                    {comingStarts.has(w.weekStart) ? (
                      <ComingHeading
                        narrow={narrow}
                        label={
                          narrow
                            ? comingWeekLabel(
                                w.weekStart,
                                w.days[6]?.date ?? w.weekStart,
                                today,
                              )
                            : weekRangeLabel(
                                w.weekStart,
                                w.days[6]?.date ?? w.weekStart,
                              )
                        }
                        seconds={comingSeconds(w)}
                        load={shownPlan ? shownPlan.plannedLoad : 0}
                        fitness={comingWeekFitness(
                          w,
                          planProjected !== undefined,
                        )}
                      />
                    ) : narrow ? (
                      weekEnd < today ? (
                        <p className="calendar-week-line">
                          <b>{comingWeekLabel(w.weekStart, weekEnd, today)}</b>
                          <span className="calendar-week-line__figures">
                            {[
                              formatDuration(shownDuration),
                              shownRideCount > 0 && shownDistance === 0
                                ? "–"
                                : km(shownDistance),
                              ...(pending
                                ? []
                                : [`Load ${Math.round(shownLoad)}`]),
                            ].join(" · ")}
                          </span>
                          <GoalWeekLabel weekStart={w.weekStart} />
                        </p>
                      ) : (
                        <p className="calendar-week-line">
                          <b>{comingWeekLabel(w.weekStart, weekEnd, today)}</b>
                          <span className="calendar-week-line__figures">
                            {thisWeekFigures()}
                          </span>
                          <GoalWeekLabel weekStart={w.weekStart} />
                        </p>
                      )
                    ) : (
                      <header className="calendar-week-total">
                        <b>{weekRangeLabel(w.weekStart, w.days[6]!.date)}</b>
                        <span>{formatDuration(shownDuration)}</span>
                        <span>
                          {shownRideCount > 0 && shownDistance === 0
                            ? "–"
                            : km(shownDistance)}
                        </span>
                        {pending ? null : (
                          <span>Load {Math.round(shownLoad)}</span>
                        )}
                        {!pending && shownPlan && shownPlan.plannedLoad > 0 ? (
                          <WeekPlanLoads week={shownPlan} />
                        ) : null}
                        <GoalWeekLabel weekStart={w.weekStart} />
                        <WeekFitnessValues fitness={shownFitness} />
                        {shownProjected && !pending ? (
                          <span>
                            <i className="plan-projected">
                              {`Projected by ${projectedDayLabel(w.days[6]?.date ?? w.weekStart)} · `}
                            </i>
                            Fitness {oneDecimal(shownProjected.fitness)} ·
                            Fatigue {oneDecimal(shownProjected.fatigue)} · Form{" "}
                            {signed(shownProjected.form)}
                          </span>
                        ) : null}
                      </header>
                    )}
                    {w.rideCount === 0 && !comingStarts.has(w.weekStart) ? (
                      <p className="calendar-empty">No Rides this week.</p>
                    ) : null}
                    <div className="calendar-days">
                      {(narrow
                        ? w.days
                            .filter(
                              (d) =>
                                d.date <= today ||
                                d.plan !== null ||
                                testDays.has(d.date),
                            )
                            .reverse()
                        : w.days
                      ).map((d) => {
                        const rowPlan =
                          narrow && d.status === "planned" && d.date >= today
                            ? d.plan
                            : null;
                        const dayMenu = (createdWith?: string | null) => (
                          <DayMenu
                            createdWith={createdWith}
                            label={dayLabel(d.date)}
                            date={d.date}
                            canPlan={canPlanDay(d, today)}
                            canSync={d.date <= today}
                            planned={
                              d.status === "planned" && d.plan
                                ? {
                                    plan: d.plan,
                                    today,
                                    onMoved: (m: string) =>
                                      notePlanChange(d.date, m),
                                    onRemoved: (m: string) =>
                                      notePlanChange(d.date, m),
                                    onFailed: (m, again) => {
                                      failedPlanDate.current = d.date;
                                      setError(m);
                                      setRetryPlan(again ? () => again : null);
                                    },
                                    onChange: () => setVersion((v) => v + 1),
                                  }
                                : undefined
                            }
                            onOpenConnections={onOpenConnections}
                            onPlan={() => {
                              setPlanDate(d.date);
                              setPlanNote(null);
                              setPlanKey((k) => k + 1);
                            }}
                            commands={commands}
                            library={library}
                            onImported={() => setVersion((v) => v + 1)}
                            onResult={(r) =>
                              setImportResults((m) => new Map(m).set(d.date, r))
                            }
                            onError={(m) => setError(m)}
                          />
                        );
                        const content = (
                          <>
                            {importResults.get(d.date) ? (
                              <ImportResults
                                label={dayLabel(d.date)}
                                result={importResults.get(d.date) ?? []}
                              />
                            ) : null}
                            <FtpTestMark date={d.date} />
                            {d.status === "not ridden" ? (
                              <NotRiddenCard name={d.plan?.name ?? ""} />
                            ) : null}
                            {d.status === "planned" &&
                            d.plan &&
                            !(narrow && d.date >= today) ? (
                              <PlannedWorkoutCard
                                library={library}
                                plan={d.plan}
                                date={d.date}
                                today={today}
                                onRide={onRidePlan}
                                onMoved={() => clearPlanFailure(d.date)}
                                onRemoved={() => clearPlanFailure(d.date)}
                                onFailed={(m, again) => {
                                  failedPlanDate.current = d.date;
                                  setError(m);
                                  setRetryPlan(again ? () => again : null);
                                }}
                                onChange={() => setVersion((v) => v + 1)}
                              />
                            ) : null}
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
                                canRetry &&
                                  syncStates?.get(r.id)?.kind === "refused"
                                  ? () => void retryRideThroughRides(r.id)
                                  : undefined,
                              );
                              return (
                                <RideMenu
                                  key={r.id}
                                  ride={r}
                                  open={menuRide === r.id}
                                  onOpenChange={(o) =>
                                    setMenuRide(o ? r.id : null)
                                  }
                                  actions={actions.filter(
                                    (a) => a.key !== "open",
                                  )}
                                  message={message}
                                  card={() =>
                                    narrow ? (
                                      <Card
                                        className="calendar-phone-ride"
                                        onSelect={() => void show(r.id)}
                                      >
                                        <span className="ride-card-when">
                                          {`${new Date(r.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${phoneStateWords(r.id)}`}
                                        </span>
                                        <span className="ride-card-title">
                                          <b>{cardRideName(r.name)}</b>
                                          {percentText(d) ? (
                                            <span className="calendar-achieved">
                                              {percentText(d)}
                                            </span>
                                          ) : null}
                                          {r.id === justFinishedId ? (
                                            <span data-just-finished>
                                              <Chip>Just finished</Chip>
                                            </span>
                                          ) : null}
                                        </span>
                                        <RideGraph ride={r} phone />
                                        <RideNumbers ride={r} />
                                      </Card>
                                    ) : (
                                      <Card
                                        className="calendar-desk-ride"
                                        onSelect={() => void show(r.id)}
                                      >
                                        <span className="ride-card-title">
                                          <b>{r.name}</b>
                                          {percentText(d) ? (
                                            <span className="calendar-achieved">
                                              {percentText(d)}
                                            </span>
                                          ) : null}
                                          {r.id === justFinishedId ? (
                                            <span data-just-finished>
                                              <Chip>Just finished</Chip>
                                            </span>
                                          ) : null}
                                          {syncDot(r.id)}
                                        </span>
                                        <RideGraph ride={r} />
                                        <RideNumbers ride={r} />
                                      </Card>
                                    )
                                  }
                                />
                              );
                            })}
                          </>
                        );
                        return (
                          <div
                            className={dayClassName(d, today, narrow)}
                            data-date={d.date}
                            key={d.date}
                          >
                            {rowPlan ? (
                              <PlanRow
                                library={library}
                                plan={rowPlan}
                                date={d.date}
                                today={today}
                                onRide={onRidePlan}
                                menu={dayMenu(d.plan?.createdWith)}
                              />
                            ) : null}
                            {narrow && !rowPlan ? (
                              <div
                                className={
                                  d.date === today
                                    ? "calendar-row calendar-row--day calendar-row--today"
                                    : "calendar-row calendar-row--day"
                                }
                              >
                                <DateColumn date={d.date} />
                                {d.rides.length > 0 ? null : dayMenu()}
                                <div className="calendar-row__main">
                                  <span className="visually-hidden">
                                    {fullDate(d.date)}
                                    {d.date === today ? ", today" : ""}
                                  </span>
                                  {content}
                                </div>
                              </div>
                            ) : rowPlan ? (
                              content
                            ) : (
                              <>
                                <div className="calendar-day-head">
                                  <div className="calendar-day-name">
                                    {dayLabel(d.date)}
                                  </div>
                                  {dayMenu(
                                    d.status === "planned"
                                      ? d.plan?.createdWith
                                      : undefined,
                                  )}
                                </div>
                                {content}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

const dayClassName = (
  d: { date: string; plan: unknown; rides: readonly unknown[] },
  today: string,
  narrow: boolean,
) => {
  const classes = ["calendar-day"];
  if (!(d.rides.length || d.plan || canPlanDay(d, today)))
    classes.push("calendar-day-empty");
  if (!narrow && d.date === today) classes.push("calendar-day--today");
  return classes.join(" ");
};

const oneDecimal = (v: number) => v.toFixed(1);
const signed = (v: number) => `${v > 0 ? "+" : ""}${oneDecimal(v)}`;

const dayBefore = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

const latestOnOrBefore = (days: readonly FitnessDay[], date: string) =>
  days.reduce<FitnessDay | null>(
    (best, d) => (d.date <= date && (!best || d.date > best.date) ? d : best),
    null,
  );

function accountClosing(
  days: readonly FitnessDay[] | undefined,
  week: TrainingWeek,
  today: string,
): TrainingWeek["fitness"] {
  if (!days) return null;
  const sunday = week.days[6]?.date ?? week.weekStart;
  const end = latestOnOrBefore(days, sunday < today ? sunday : today);
  if (!end || end.date < week.weekStart) return null;
  const before = latestOnOrBefore(days, dayBefore(week.weekStart));
  return {
    fitness: end.fitness,
    fatigue: end.fatigue,
    form: end.form,
    ramp: before ? end.fitness - before.fitness : Number.NaN,
  };
}

function weekClassName(narrow: boolean, coming: boolean): string {
  if (!narrow) return "calendar-week";
  if (coming) return "calendar-week calendar-week--phone calendar-week--coming";
  return "calendar-week calendar-week--phone";
}

function ComingHeading({
  narrow,
  label,
  seconds,
  load,
  fitness,
}: {
  narrow: boolean;
  label: string;
  seconds: number;
  load: number;
  fitness: number | undefined;
}) {
  const parts = (
    <>
      {seconds > 0 ? <span>{formatDuration(seconds)}</span> : null}
      {load > 0 ? <span>Load {Math.round(load)}</span> : null}
      {fitness !== undefined ? (
        <span>Fitness {oneDecimal(fitness)}</span>
      ) : null}
    </>
  );
  const figures = [
    seconds > 0 ? formatDuration(seconds) : null,
    load > 0 ? `Load ${Math.round(load)}` : null,
    fitness !== undefined ? `Fitness ${Math.round(fitness)}` : null,
  ].filter((f) => f !== null);
  return narrow ? (
    <p className="calendar-week-line calendar-week-line--coming">
      <b>{label}</b>
      <span className="calendar-week-line__figures">{figures.join(" · ")}</span>
    </p>
  ) : (
    <header className="calendar-week-total">
      <b>{label}</b>
      {parts}
    </header>
  );
}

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
      {Number.isNaN(fitness.ramp) ? null : (
        <span>Ramp {signed(fitness.ramp)}</span>
      )}
    </span>
  );
}

function RideGraph({ ride, phone }: { ride: RideSummary; phone?: boolean }) {
  if (ride.outdoor && ride.routeShape)
    return phone ? (
      <CardRouteMap points={ride.routeShape} />
    ) : (
      <RouteShape points={ride.routeShape} />
    );
  return <PowerGraph ride={ride} />;
}

function PowerGraph({ ride }: { ride: RideSummary }) {
  if (ride.blocks && ride.blocks.length > 0)
    return <BlockChart blocks={ride.blocks} />;
  return <PowerBars slices={ride.powerGraph} label="Ride" />;
}

const ZONE_EDGES = [56, 76, 91, 106, 121, 151];
const r2 = (n: number): string => String(Number(n.toFixed(2)));

type ChartPoint = readonly [number, number];
interface ChartPiece {
  readonly zone: number;
  readonly pts: ChartPoint[];
}

function blockPieces(blocks: readonly RideBlock[]): ChartPiece[] {
  const total = blocks.reduce((a, b) => a + b.seconds, 0);
  const top = Math.max(
    100,
    ...blocks.flatMap((b) => [b.fromPercent, b.toPercent]),
  );
  const yOf = (p: number) => 24 - (p / top) * 24;
  const pieces: ChartPiece[] = [];
  let at = 0;
  for (const b of blocks) {
    const x0 = (at / total) * 100;
    at += b.seconds;
    const x1 = (at / total) * 100;
    const lo = Math.min(b.fromPercent, b.toPercent);
    const hi = Math.max(b.fromPercent, b.toPercent);
    const cuts = ZONE_EDGES.filter((e) => e > lo && e < hi);
    if (b.toPercent < b.fromPercent) cuts.reverse();
    const marks = [b.fromPercent, ...cuts, b.toPercent];
    const xOf = (p: number) =>
      x0 + ((p - b.fromPercent) / (b.toPercent - b.fromPercent)) * (x1 - x0);
    marks.forEach((pa, i) => {
      const pb = marks[i + 1];
      if (pb === undefined) return;
      const xa = i === 0 ? x0 : xOf(pa);
      const xb = i + 2 === marks.length ? x1 : xOf(pb);
      pieces.push({
        zone: zoneOf((pa + pb) / 2),
        pts: [
          [xa, yOf(pa)],
          [xb, yOf(pb)],
        ],
      });
    });
  }
  return pieces;
}

function mergeZones(pieces: readonly ChartPiece[]): ChartPiece[] {
  const groups: ChartPiece[] = [];
  for (const p of pieces) {
    const last = groups.at(-1);
    if (!last || last.zone !== p.zone) {
      groups.push({ zone: p.zone, pts: [...p.pts] });
      continue;
    }
    for (const pt of p.pts) {
      const prev = last.pts.at(-1);
      if (!prev || r2(prev[0]) !== r2(pt[0]) || r2(prev[1]) !== r2(pt[1]))
        last.pts.push(pt);
    }
  }
  return groups;
}

function BlockChart({ blocks }: { blocks: readonly RideBlock[] }) {
  const groups = mergeZones(blockPieces(blocks));
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="calendar-graph"
      role="img"
      aria-label="Power over the Ride, coloured by Zone"
    >
      {groups.map((g, i) => {
        const first = g.pts[0];
        const last = g.pts.at(-1);
        if (!first || !last) return null;
        const pts = [[first[0], 24], ...g.pts, [last[0], 24]];
        return (
          <polygon
            key={i}
            points={pts
              .map((p) => `${r2(p[0] ?? 0)},${r2(p[1] ?? 0)}`)
              .join(" ")}
            fill={ZONES[g.zone]?.colour}
          />
        );
      })}
    </svg>
  );
}

function PlanGraph({
  text,
  ftp,
  thresholdHeartRate,
}: {
  text: string;
  ftp: number | null;
  thresholdHeartRate: number | null;
}) {
  const parsed = parseWorkout(text, thresholdHeartRate);
  if (!parsed.ok) return null;
  const percent = planWorkout(parsed.workout, ftp).percent ?? [];
  const n = Math.min(48, percent.length);
  const slices = Array.from({ length: n }, (_, i) => {
    const part = percent.slice(
      Math.floor((i * percent.length) / n),
      Math.floor(((i + 1) * percent.length) / n),
    );
    const percentOfFtp = part.reduce((a, b) => a + b, 0) / part.length;
    return { percentOfFtp, zone: zoneOf(percentOfFtp) };
  });
  return <PowerBars slices={slices} label="Workout" />;
}

function PowerBars({
  slices,
  label,
}: {
  slices: readonly { percentOfFtp: number; zone: number }[];
  label: string;
}) {
  if (slices.length === 0) return null;
  const top = Math.max(100, ...slices.map((s) => s.percentOfFtp));
  const w = 100 / slices.length;
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="calendar-graph"
      role="img"
      aria-label={`Power over the ${label}, coloured by Zone`}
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

function projectedDayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`)
    .toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
    .replace(",", "");
}

function fullDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

function DateColumn({ date }: { date: string }) {
  const short = new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    timeZone: "UTC",
  });
  return (
    <span className="calendar-row__date" aria-hidden="true">
      <span className="calendar-row__weekday">{short}</span>
      <span className="calendar-row__number">{Number(date.slice(8))}</span>
    </span>
  );
}

function PlanRow({
  library,
  plan,
  date,
  today,
  onRide,
  menu,
}: {
  library: Library;
  plan: PlannedWorkout;
  date: string;
  today: string;
  onRide?: ((plan: PlannedWorkout) => void) | undefined;
  menu: ReactNode;
}) {
  const isToday = date === today;
  const rider = useRiderSettings(library);
  const seconds = planDuration(plan, rider.thresholdHeartRate);
  const zone = mainZone(plan.text, null, rider.thresholdHeartRate);
  const facts = [
    seconds === null ? "–" : formatDuration(seconds),
    planLoadText(plan),
    ...(zone ? [zone.name] : []),
  ].join(" · ");
  const full = fullDate(date);
  return (
    <div
      className={
        isToday
          ? "calendar-row calendar-row--today calendar-row--plan-today"
          : "calendar-row"
      }
      data-zone={zone?.id}
    >
      <DateColumn date={date} />
      <span
        className={
          zone
            ? "calendar-row__bar"
            : "calendar-row__bar calendar-row__bar--plain"
        }
      />
      <span className="calendar-row__main">
        <span className="visually-hidden">
          {full}
          {isToday ? ", today" : ""}
        </span>
        <b>{plan.name}</b>
        <span className="calendar-row__facts">{facts}</span>
        {isToday ? (
          <PlanGraph
            text={plan.text}
            ftp={rider.ftp}
            thresholdHeartRate={rider.thresholdHeartRate}
          />
        ) : null}
        {isToday && onRide ? (
          <Button
            variant="primary"
            className="calendar-row__ride"
            aria-label={`Ride ${plan.name}`}
            onClick={() => onRide(plan)}
          >
            Ride
          </Button>
        ) : null}
      </span>
      {menu}
    </div>
  );
}
