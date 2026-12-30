// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  type FileImport,
  type FitnessDay,
  fitnessStart,
  importedServerId,
  isOutdoorRideId,
  type Library,
  localDay,
  peakRides,
  type RideBests,
  type RideSummary,
  type StartingForm,
  type StoredWorkout,
  type TrainingWeek,
  trainingCalendar,
  ZONES,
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
import { riderSettings } from "./accountSettings.js";
import { CalendarSync, calendarSyncState } from "./CalendarSync.js";
import { CardRouteMap, RouteShape } from "./CardRouteMap.js";
import { EmptyCalendar } from "./calendarGuide.js";
import type { CalendarListShown, CalendarRange } from "./calendarRange.js";
import { WEEK_CHUNK } from "./calendarWindow.js";
import { DayMenu, ImportResults, UploadFit } from "./DayMenu.js";
import { deleteRideWithApproval } from "./deleteRide.js";
import { FtpTestMark } from "./FtpTestMark.js";
import {
  cardRideName,
  dayLabel,
  formatDuration,
  rideWhen,
  weekRangeLabel,
} from "./format.js";
import { readGoal } from "./ftpGoal.js";
import { GoalWeekLabel } from "./GoalWeekLabel.js";
import { OutdoorRidePanel } from "./OutdoorRidePanel.js";
import { type OpenedRide, openRide } from "./openAccountRide.js";
import { PlannedWorkoutCard } from "./PlannedWorkoutCard.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { placePeakRides } from "./placePeakRides.js";
import { canPlanDay } from "./planning.js";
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
import { PLAN_NOT_SAVED } from "./accountPlans.js";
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
  onRidePlan?: ((plan: { name: string; text: string }) => void) | undefined;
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
  const [weeksBack, setWeeksBack] = useState(0);
  const pendingWeek = useRef<string | null>(null);
  useEffect(() => {
    const week = pendingWeek.current;
    if (!week) return;
    const node = document.querySelector<HTMLElement>(
      `.calendar-week[data-week-start="${week}"]`,
    );
    if (!node) return;
    pendingWeek.current = null;
    const barHeight =
      document.querySelector<HTMLElement>(".calendar-week-row-bar")
        ?.offsetHeight ?? 0;
    window.scrollTo({
      top: node.getBoundingClientRect().top + window.scrollY - barHeight,
    });
  });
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
  const [planDate, setPlanDate] = useState<string | null>(null);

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
  const { weeks, projections } = trainingCalendar({
    rides: rides ?? [],
    plans: accountRange ? [...accountRange.plans] : library.plans,
    today,
    start,
  });
  const projectionByWeek = new Map(projections.map((p) => [p.weekStart, p]));
  const todayIndex = Math.max(
    0,
    weeks.findIndex((w) => w.days.some((d) => d.date === today)),
  );
  const rowWeek = weeks[todayIndex + weeksBack];
  const stepWeek = (by: 1 | -1) => {
    const next = weeksBack + by;
    if (next < 0 || todayIndex + next > weeks.length - 1) return;
    const target = weeks[todayIndex + next];
    if (target) pendingWeek.current = target.weekStart;
    setWeeksBack(next);
  };
  const accountLatest = accountFitness?.days
    ? latestOnOrBefore(accountFitness.days, today)
    : undefined;
  const todayPlan =
    (accountRange ? accountRange.plans : library.plans).find(
      (p) => p.date === today,
    ) ?? null;
  const todayRidden = weeks
    .flatMap((w) => w.days)
    .some((d) => d.date === today && d.status !== "planned" && d.plan);
  const plannedDays = accountRange ? accountRange.plans : library.plans;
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
          {retryPlan && error === PLAN_NOT_SAVED ? (
            <Button onClick={retryPlan}>Try again</Button>
          ) : null}
          <PlanningCalendar
            key={planKey}
            today={today}
            initialPickDate={planKey > 0 ? (planDate ?? today) : null}
            library={library}
            {...(accountWorkouts ? { accountWorkouts } : {})}
            rides={rides ?? []}
            start={start}
            signedIn={accountFitness !== undefined}
            accountDays={accountFitness?.days}
            onRide={onRidePlan}
            onOpenSettings={onOpenSettings}
            onChange={() => setVersion((v) => v + 1)}
          />
          {rides?.length === 0 ? (
            <EmptyCalendar
              onRide={onStartRide}
              onPlan={() => {
                setPlanDate(null);
                setPlanKey((k) => k + 1);
              }}
            />
          ) : null}
          {rides ? (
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
          {narrow && todayPlan && !todayRidden ? (
            <PlannedWorkoutCard
              featured
              library={library}
              plan={todayPlan}
              date={today}
              today={today}
              onRide={onRidePlan}
              onMoved={() => clearPlanFailure(today)}
              onRemoved={() => clearPlanFailure(today)}
              onFailed={(m, again) => {
                failedPlanDate.current = today;
                setError(m);
                setRetryPlan(again ? () => again : null);
              }}
              onChange={() => setVersion((v) => v + 1)}
            />
          ) : null}
          {narrow && rides !== null ? (
            <WeekBar
              days={rowWeek?.days ?? []}
              today={today}
              atCurrent={weeksBack === 0}
              atOldest={todayIndex + weeksBack >= weeks.length - 1}
              onStep={stepWeek}
            />
          ) : null}
          {(rides === null && !error) || accountList === "loading" ? (
            listLoading
          ) : accountList === "failed" ? (
            listFailed
          ) : (
            <WeeksScroller
              weeks={weeks}
              initialShown={weeksShown.current}
              minShown={todayIndex + weeksBack + 1}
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
                const firstFuturePlan = (
                  accountRange ? accountRange.plans : library.plans
                )
                  .map((p) => p.date)
                  .filter((d) => d >= today)
                  .sort()[0];
                const accountProjected =
                  firstFuturePlan !== undefined &&
                  firstFuturePlan <= (w.days[6]?.date ?? w.weekStart)
                    ? account?.projected
                    : undefined;
                const shownProjected = accountProjected ?? planProjected;
                return (
                  <div
                    className={
                      narrow
                        ? "calendar-week calendar-week--phone"
                        : "calendar-week"
                    }
                    key={w.weekStart}
                    data-week-start={w.weekStart}
                  >
                    {narrow ? (
                      <p className="calendar-week-line">
                        <b>
                          {weekRangeLabel(
                            w.weekStart,
                            w.days[6]?.date ?? w.weekStart,
                          )}
                        </b>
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
                      </p>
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
                    {w.rideCount === 0 ? (
                      <p className="calendar-empty">No Rides this week.</p>
                    ) : null}
                    <div className="calendar-days">
                      {(narrow
                        ? w.days
                            .filter((d) => d.date <= today || d.plan !== null)
                            .reverse()
                        : w.days
                      ).map((d) => (
                        <div
                          className={dayClassName(d, today, narrow)}
                          data-date={d.date}
                          key={d.date}
                        >
                          {narrow && d.rides.length > 0 ? null : (
                            <div className="calendar-day-head">
                              <div className="calendar-day-name">
                                {dayLabel(d.date)}
                              </div>
                              <DayMenu
                                label={dayLabel(d.date)}
                                date={d.date}
                                canPlan={canPlanDay(d, today)}
                                canSync={d.date <= today}
                                onOpenConnections={onOpenConnections}
                                onPlan={() => {
                                  setPlanDate(d.date);
                                  setPlanKey((k) => k + 1);
                                }}
                                commands={commands}
                                library={library}
                                onImported={() => setVersion((v) => v + 1)}
                                onResult={(r) =>
                                  setImportResults((m) =>
                                    new Map(m).set(d.date, r),
                                  )
                                }
                                onError={(m) => setError(m)}
                              />
                            </div>
                          )}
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
                          !(narrow && d.date === today) ? (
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
                                        {`${rideWhen(r.startedAt)}${phoneStateWords(r.id)}`}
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
                        </div>
                      ))}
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

function dayRide(rides: readonly RideSummary[]) {
  return [...rides].sort((a, b) => b.durationSeconds - a.durationSeconds)[0];
}

function mostlyZone(ride: RideSummary) {
  const counts = new Array<number>(ZONES.length).fill(0);
  for (const s of ride.powerGraph ?? [])
    counts[s.zone] = (counts[s.zone] ?? 0) + 1;
  const top = Math.max(...counts);
  return top > 0 ? ZONES[counts.indexOf(top)] : undefined;
}

function goToDay(date: string) {
  const day = document.querySelector<HTMLElement>(
    `.calendar-day[data-date="${date}"]`,
  );
  if (!day) return;
  day.scrollIntoView({ block: "start" });
  day.querySelector<HTMLElement>(".ride-menu-button")?.focus();
}

const SWIPE_MIN = 40;

function WeekBar({
  days,
  today,
  atCurrent,
  atOldest,
  onStep,
}: {
  days: ReadonlyArray<{
    date: string;
    rides: readonly RideSummary[];
    plan: unknown;
  }>;
  today: string;
  atCurrent: boolean;
  atOldest: boolean;
  onStep: (by: 1 | -1) => void;
}) {
  const down = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="calendar-week-row-bar"
      onPointerDown={(e) => {
        if (e.pointerType !== "touch") return;
        down.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const from = down.current;
        down.current = null;
        if (!from || e.pointerType !== "touch") return;
        const dx = e.clientX - from.x;
        const dy = e.clientY - from.y;
        if (Math.abs(dx) < SWIPE_MIN || Math.abs(dy) > Math.abs(dx)) return;
        if (dx > 0 && !atOldest) onStep(1);
        else if (dx < 0 && !atCurrent) onStep(-1);
      }}
    >
      <div className="calendar-week-row-steps">
        <Button disabled={atOldest} onClick={() => onStep(1)}>
          Previous week
        </Button>
        <Button disabled={atCurrent} onClick={() => onStep(-1)}>
          Next week
        </Button>
      </div>
      <WeekRow days={days} today={today} current={atCurrent} />
    </div>
  );
}

function WeekRow({
  days,
  today,
  current,
}: {
  days: ReadonlyArray<{
    date: string;
    rides: readonly RideSummary[];
    plan: unknown;
  }>;
  today: string;
  current: boolean;
}) {
  if (days.length !== 7) return null;
  return (
    <ol
      className="calendar-week-row"
      aria-label={current ? "This week" : "Week"}
    >
      {days.map((d, i) => {
        const longest = dayRide(d.rides);
        const picked = longest ? mostlyZone(longest) : undefined;
        const isToday = d.date === today;
        let rideLabel = "";
        if (longest)
          rideLabel = picked ? `, Ride, mostly ${picked.name}` : ", Ride";
        const content = (
          <>
            <span className="visually-hidden">
              {dayLabel(d.date)}
              {rideLabel}
            </span>
            <b aria-hidden="true">{"MTWTFSS"[i]}</b>
            <span aria-hidden="true">{Number(d.date.slice(8))}</span>
            {longest ? (
              <svg viewBox="0 0 8 8" aria-hidden="true">
                <circle
                  className={
                    picked
                      ? "calendar-week-row-dot"
                      : "calendar-week-row-dot calendar-week-row-dot--plain"
                  }
                  cx="4"
                  cy="4"
                  r="4"
                  fill={picked ? picked.colour : "currentColor"}
                />
              </svg>
            ) : null}
          </>
        );
        return (
          <li
            key={d.date}
            className={
              isToday
                ? "calendar-week-row-day calendar-week-row-day--today"
                : "calendar-week-row-day"
            }
            {...(isToday ? { "aria-current": "date" as const } : {})}
          >
            {d.date <= today || d.plan !== null ? (
              <Button
                className="calendar-week-row-go"
                onClick={() => goToDay(d.date)}
              >
                {content}
              </Button>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ol>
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
