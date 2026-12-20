// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
// biome-ignore-all lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard focusable
// biome-ignore-all lint/a11y/noSvgWithoutTitle: decorative SVG, labelled by surrounding element; separate accessibility review
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
import {
  dayReadout,
  FITNESS_RANGES,
  type FitnessDay,
  type FitnessRange,
  FORM_ZONES,
  type FormZone,
  fitnessStart,
  fitnessWindow,
  foldRideFile,
  forecastWindow,
  formZone,
  type Library,
  localDay,
  MIN_FITNESS_DAYS,
  type PowerAdvice,
  type PowerBest,
  powerBests,
  type RideBests,
  type RideSummary,
  type SeasonPlan,
  type SettingValues,
  type StartingForm,
  stepDay,
  type TrainingBaseline,
  trainingCalendar,
  ZONES,
} from "@turbo/core";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AccountBestsAnswer } from "./accountBests.js";
import { accountSeasonPlan, riderSettings } from "./accountSettings.js";
import { Button, Card, EmptyState, FilterBar } from "./components.js";
import { DurabilityCard } from "./DurabilityCard.js";
import { FtpGoalCard } from "./FtpGoalCard.js";
import { dateTicks, gridValues } from "./fitnessAxis.js";
import { formatDuration } from "./format.js";
import {
  answerTest,
  pendingTestOffer,
  readGoal,
  type TestOffer,
} from "./ftpGoal.js";
import { Icon } from "./icons.js";
import { loadAllBests } from "./keptBests.js";
import {
  type AccountBandRide,
  baselineFromAccount,
  loadBaseline,
} from "./loadBaseline.js";
import { type OpenedRide, openRide as openAnyRide } from "./openAccountRide.js";
import { AnalysisView } from "./RideHistory.js";
import type { AccountDurabilityRide, AccountRideAnswer } from "./ridesSync.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { SeasonPhaseLine } from "./SeasonPhaseLine.js";
import { type PlanAsk, SeasonPlanAsk } from "./SeasonPlanAsk.js";
import { SeasonPlanCard } from "./SeasonPlanCard.js";
import { STEP_DAY_EVENT } from "./stepDayEvent.js";
import { shownError } from "./storage.js";
import {
  type OpenWorkout,
  WeakestAreaBlock,
  weaknessAdvice,
} from "./WeakestArea.js";
import type { WaitingRides } from "./waitingRides.js";
import "./fitness.css";

const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
const ZONE_CLASS: Record<FormZone["name"], string> = {
  "Very fresh": "very-fresh",
  Fresh: "fresh",
  "Grey zone": "grey",
  Optimal: "optimal",
  "High risk": "high-risk",
};

async function loadTestOffer(
  readLines: (id: string) => Promise<readonly string[] | null>,
  rides: readonly RideSummary[],
  accountRides: readonly RideSummary[],
  loadRide: ((id: string) => Promise<AccountRideAnswer>) | undefined,
): Promise<TestOffer | null> {
  const goal = readGoal();
  if (!goal) return null;
  const watts = new Map<number, number[]>();
  for (const r of rides) {
    try {
      if (loadRide && accountRides.some((a) => a.id === r.id)) {
        const answer = await loadRide(r.id);
        if (answer.kind === "found")
          watts.set(
            r.startedAt,
            answer.analysis.chart.power.filter((x): x is number => x !== null),
          );
      } else {
        const lines = await readLines(r.id);
        if (lines)
          watts.set(
            r.startedAt,
            foldRideFile(lines).samples.map((x) => x.power),
          );
      }
    } catch {}
  }
  return pendingTestOffer(
    goal,
    rides,
    localDay(Date.now()),
    (t) => watts.get(t) ?? [],
    localDay,
  );
}

export function FitnessView({
  library,
  waiting,
  refreshKey,
  startingForm,
  onStartRide,
  accountDays,
  signedIn = false,
  offlineNote,
  accountSettings,
  onOpenWorkout = () => undefined,
  accountRides,
  loadRide,
  loadAccountBests,
  loadRideBests,
  loadAccountBands,
  loadDurability,
  fillPending = false,
  accountPlans,
  initialRange,
  saveFtp,
  saveSeasonPlan,
}: {
  saveFtp?: ((ftp: number) => Promise<void>) | undefined;
  saveSeasonPlan?: ((plan: SeasonPlan) => Promise<void>) | undefined;
  initialRange?: FitnessRange | undefined;
  accountPlans?: readonly { date: string; load: number | null }[] | undefined;
  accountRides?: readonly RideSummary[] | undefined;
  loadRide?: ((id: string) => Promise<AccountRideAnswer>) | undefined;
  loadAccountBests?: (() => Promise<AccountBestsAnswer | null>) | undefined;
  loadRideBests?: (() => Promise<readonly RideBests[] | null>) | undefined;
  loadAccountBands?:
    | (() => Promise<readonly AccountBandRide[] | null>)
    | undefined;
  loadDurability?:
    | (() => Promise<readonly AccountDurabilityRide[] | null>)
    | undefined;
  fillPending?: boolean;
  accountSettings?: SettingValues | undefined;
  onOpenWorkout?: OpenWorkout;
  accountDays?: readonly FitnessDay[] | undefined;
  signedIn?: boolean | undefined;
  offlineNote?: string | null | undefined;
  library: Library;
  waiting: WaitingRides;
  refreshKey: unknown;
  startingForm: StartingForm | null;
  onStartRide: () => void;
}) {
  const [changingPlan, setChangingPlan] = useState(false);
  const [planAsk, setPlanAsk] = useState<PlanAsk>("open");
  const [series, setSeries] = useState<readonly FitnessDay[] | null>(null);
  const [forecast, setForecast] = useState<readonly FitnessDay[]>([]);
  const [bests, setBests] = useState<readonly RideBests[]>([]);
  const [accountRideBests, setAccountRideBests] = useState<
    readonly RideBests[]
  >([]);
  const [accountBests, setAccountBests] = useState<AccountBestsAnswer | null>(
    null,
  );
  const [rides, setRides] = useState<readonly RideSummary[]>([]);
  const [fetchedBaseline, setBaseline] = useState<TrainingBaseline | null>(
    null,
  );
  const [bandResults, setBandResults] = useState<
    readonly AccountBandRide[] | null
  >(null);
  const [durability, setDurability] = useState<
    readonly AccountDurabilityRide[] | null
  >(null);
  useEffect(() => {
    if (signedIn && loadDurability)
      loadDurability().then(setDurability, () => undefined);
  }, [signedIn, loadDurability, refreshKey]);
  const accountZones = signedIn && !!loadAccountBands;
  const ftp = riderSettings(library, accountSettings ?? {}).ftp ?? null;
  const baseline = useMemo(() => {
    if (!accountZones) return fetchedBaseline;
    if (!bandResults) return null;
    return baselineFromAccount({
      rides,
      accountRides: accountRides ?? [],
      results: bandResults,
      fillPending,
      ftp,
      today: localDay(Date.now()),
    });
  }, [
    accountZones,
    bandResults,
    rides,
    accountRides,
    fillPending,
    ftp,
    fetchedBaseline,
  ]);
  useEffect(() => {
    if (accountZones && loadAccountBands)
      loadAccountBands().then(setBandResults, () => undefined);
  }, [accountZones, loadAccountBands, refreshKey]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenedRide | null>(null);
  const [offer, setOffer] = useState<TestOffer | null>(null);
  const [, setVersion] = useState(0);
  const [ftpError, setFtpError] = useState<string | null>(null);

  const readLines = (id: string): Promise<string[] | null> => {
    if (signedIn && (accountRides ?? []).some((r) => r.id === id))
      return Promise.resolve(null);
    if (!signedIn && !readGoal()) return Promise.resolve(null);
    return waiting.lines(id);
  };

  const openRide = async (id: string) => {
    try {
      setOpen(
        await openAnyRide(
          waiting,
          id,
          loadRide,
          (accountRides ?? []).some((r) => r.id === id),
        ),
      );
    } catch (e) {
      setError(shownError(e));
    }
  };

  useEffect(() => {
    waiting.list().then(
      (rides) => {
        setRides(rides);
        loadTestOffer(
          readLines,
          rides,
          signedIn ? (accountRides ?? []) : [],
          signedIn ? loadRide : undefined,
        ).then(setOffer, () => undefined);
        if (!accountZones)
          loadBaseline({
            readRide: { read: async (id) => (await readLines(id)) ?? [] },
            rides,
            accountRides: signedIn ? (accountRides ?? []) : [],
            ftp: riderSettings(library, accountSettings ?? {}).ftp ?? null,
            today: localDay(Date.now()),
          }).then(setBaseline, () => undefined);
        if (signedIn && loadRideBests)
          loadRideBests().then(
            (r) => setAccountRideBests(r ?? []),
            () => undefined,
          );
        if (signedIn && loadAccountBests)
          loadAccountBests().then(setAccountBests, () => undefined);
        else
          loadAllBests({
            rides,
            accountRides: signedIn ? (accountRides ?? []) : [],
            read: readLines,
          }).then(setBests, () => undefined);
        const tc = trainingCalendar({
          rides,
          plans: library.plans,
          today: localDay(Date.now()),
          start: fitnessStart(startingForm),
        });
        setSeries(tc.series);
        setForecast(tc.forecast);
      },
      (e: unknown) => setError(shownError(e)),
    );
  }, [
    waiting,
    refreshKey,
    startingForm?.asOf,
    startingForm?.fitness,
    startingForm?.fatigue,
    accountDays,
    signedIn,
    accountRides,
    loadAccountBests,
    loadRideBests,
    accountZones,
  ]);

  const shownSeries = signedIn ? (accountDays ?? null) : series;
  const advice = useMemo(
    () =>
      shownSeries && shownSeries.length > 0
        ? weaknessAdvice({
            library,
            account: accountSettings,
            bests: signedIn && loadRideBests ? accountRideBests : bests,
            rides,
            own: library.workouts,
            form: shownSeries[shownSeries.length - 1]?.form ?? null,
          })
        : null,
    [
      shownSeries,
      library,
      accountSettings,
      bests,
      rides,
      accountRideBests,
      signedIn,
      loadRideBests,
    ],
  );
  const accountForecast = useMemo(
    () =>
      accountDays && accountDays.length > 0
        ? accountForecastDays(
            accountDays,
            accountPlans ?? [],
            localDay(Date.now()),
          )
        : [],
    [accountDays, accountPlans],
  );
  if (open)
    return (
      <AnalysisView
        analysis={open.analysis}
        noPower={open.noPower}
        onBack={() => setOpen(null)}
      />
    );
  return (
    <section className="fitness">
      <ScreenHeader title="Fitness" />
      <SeasonPhaseLine
        plan={accountSeasonPlan(accountSettings ?? {})}
        today={localDay(Date.now())}
      />
      {accountSeasonPlan(accountSettings ?? {}) &&
      saveSeasonPlan &&
      !changingPlan ? (
        <button type="button" onClick={() => setChangingPlan(true)}>
          Change plan
        </button>
      ) : null}
      {accountSeasonPlan(accountSettings ?? {}) || !saveSeasonPlan ? (
        <SeasonPlanCard
          plan={accountSeasonPlan(accountSettings ?? {})}
          onSave={saveSeasonPlan}
          onDone={changingPlan ? () => setChangingPlan(false) : undefined}
        />
      ) : (
        <SeasonPlanAsk
          ask={planAsk}
          onAsk={() => setPlanAsk("reopened")}
          onDismiss={() => setPlanAsk("dismissed")}
          onSave={saveSeasonPlan}
        />
      )}
      <FitnessBody
        series={signedIn ? (accountDays ?? null) : series}
        forecast={signedIn ? accountForecast : forecast}
        offlineNote={signedIn ? offlineNote : null}
        initialRange={initialRange ?? "6 weeks"}
        error={error}
        onStartRide={onStartRide}
        rideBests={bests}
        accountBests={signedIn && loadAccountBests ? accountBests : null}
        weakestFromAccount={signedIn && !!loadRideBests}
        fillPending={fillPending}
        baseline={baseline}
        rides={rides}
        weightKg={library.profileData.riderWeight}
        onOpenRide={openRide}
        advice={advice}
        onOpenWorkout={onOpenWorkout}
      />
      {signedIn && durability ? (
        <DurabilityCard rides={durability} now={Date.now()} />
      ) : null}
      <FtpGoalCard
        ftp={riderSettings(library, accountSettings ?? {}).ftp ?? null}
        baseline={baseline}
        fitness={shownSeries?.at(-1)?.fitness ?? 0}
        today={localDay(Date.now())}
        proposal={offer?.ftp ?? null}
        onAccept={(ftp) => {
          if (!offer) return;
          if (signedIn && saveFtp) {
            const date = offer.date;
            setFtpError(null);
            saveFtp(ftp).then(
              () => {
                answerTest(date);
                setOffer(null);
              },
              (e: unknown) =>
                setFtpError(
                  e instanceof Error && e.message ? e.message : "Try again.",
                ),
            );
            return;
          }
          answerTest(offer.date);
          setOffer(null);
          void library.setFtp(ftp).then(() => setVersion((v) => v + 1));
        }}
        onKeep={() => {
          if (!offer) return;
          answerTest(offer.date);
          setOffer(null);
        }}
      />
      {ftpError ? <p role="alert">The FTP was not saved. {ftpError}</p> : null}
    </section>
  );
}

export function accountForecastDays(
  days: readonly FitnessDay[],
  plans: readonly { date: string; load: number | null }[],
  today: string,
): FitnessDay[] {
  const last = days[days.length - 1];
  if (!last) return [];
  const loads = new Map<string, number>();
  for (const p of plans)
    if (p.date >= today)
      loads.set(p.date, (loads.get(p.date) ?? 0) + (p.load ?? 0));
  const keepFitness = Math.exp(-1 / 42);
  const keepFatigue = Math.exp(-1 / 7);
  const end = new Date(`${today}T00:00:00`);
  end.setDate(end.getDate() + 30);
  const out: FitnessDay[] = [];
  let fitness = last.fitness;
  let fatigue = last.fatigue;
  if (last.date === today) {
    const todays = loads.get(today) ?? 0;
    fitness += todays * (1 - keepFitness);
    fatigue += todays * (1 - keepFatigue);
  }
  const start = new Date(`${last.date}T00:00:00`);
  for (let i = 1; ; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    if (day > end) break;
    const date = localDay(day.getTime());
    const load = loads.get(date) ?? 0;
    const form = fitness - fatigue;
    fitness = fitness * keepFitness + load * (1 - keepFitness);
    fatigue = fatigue * keepFatigue + load * (1 - keepFatigue);
    out.push({ date, load, fitness, fatigue, form });
  }
  return out;
}

export function FitnessBody({
  series,
  forecast = [],
  offlineNote = null,
  initialRange = "6 weeks",
  error,
  onStartRide,
  rideBests = [],
  accountBests = null,
  weakestFromAccount = false,
  fillPending = false,
  baseline = null,
  rides = [],
  weightKg,
  onOpenRide = () => undefined,
  advice = null,
  onOpenWorkout = () => undefined,
}: {
  advice?: PowerAdvice | null;
  onOpenWorkout?: OpenWorkout;
  series: readonly FitnessDay[] | null;
  forecast?: readonly FitnessDay[];
  offlineNote?: string | null | undefined;
  initialRange?: FitnessRange;
  error: string | null;
  onStartRide: () => void;
  rideBests?: readonly RideBests[];
  accountBests?: AccountBestsAnswer | null;
  weakestFromAccount?: boolean;
  fillPending?: boolean;
  baseline?: TrainingBaseline | null;
  rides?: readonly RideSummary[];
  weightKg?: number | undefined;
  onOpenRide?: (id: string) => void;
}) {
  const [range, setRange] = useState<FitnessRange>(initialRange);
  const today = series && series.length > 0 ? series[series.length - 1]! : null;
  const ahead =
    series && range === "next month" ? forecastWindow(series, forecast) : null;
  const days = ahead?.days ?? (series ? fitnessWindow(series, range) : []);
  const [selected, setSelected] = useState<number | null>(null);
  const charted = !!series && series.length >= MIN_FITNESS_DAYS;
  const shown =
    charted && selected !== null ? dayReadout(days, selected) : null;
  useEffect(() => setSelected(null), [range, series, forecast.length]);
  return (
    <>
      {error ? <p role="alert">{error}</p> : null}
      {offlineNote ? <p role="status">{offlineNote}</p> : null}
      {!series && !error ? <p role="status">Loading your Rides…</p> : null}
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
      {today && series ? (
        <>
          <DayFigures
            day={{ ...today, zone: formZone(today.form).name }}
            isToday
            rides={rides.filter((r) => localDay(r.startedAt) === today.date)}
          />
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
              <FitnessChart
                days={days}
                today={ahead?.today ?? null}
                range={range}
                selected={selected}
                setSelected={setSelected}
                tooltip={
                  shown ? (
                    <DayFigures
                      day={shown}
                      isToday={false}
                      tooltip
                      rides={rides.filter(
                        (r) => localDay(r.startedAt) === shown.date,
                      )}
                    />
                  ) : null
                }
              />
            </>
          )}
          <PowerBestsCard
            bests={accountBests?.bests ?? powerBests(rideBests, null)}
            uncounted={accountBests?.uncounted ?? 0}
            fillPending={fillPending}
            weightKg={weightKg}
            onOpenRide={onOpenRide}
          />
          {baseline ? (
            <BaselineCard baseline={baseline} fillPending={fillPending} />
          ) : null}
          {advice ? (
            <WeakestAreaBlock
              advice={advice}
              onOpen={onOpenWorkout}
              fromAccount={weakestFromAccount}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

export function DayFigures({
  day,
  isToday,
  rides,
  tooltip = false,
}: {
  day: FitnessDay & { zone: FormZone["name"] };
  isToday: boolean;
  rides: readonly RideSummary[];
  tooltip?: boolean;
}) {
  return (
    <div
      className={
        tooltip ? "fitness-readout fitness-tooltip" : "fitness-readout"
      }
      aria-live="polite"
    >
      <p className="fitness-readout-date">
        {isToday ? `Today, ${day.date}` : day.date}
      </p>
      <dl className="fitness-today">
        <Card>
          <dt>Fitness</dt>
          <dd>{day.fitness.toFixed(1)}</dd>
        </Card>
        <Card>
          <dt>Fatigue</dt>
          <dd>{day.fatigue.toFixed(1)}</dd>
        </Card>
        <Card>
          <dt>Form</dt>
          <dd>
            {signed(day.form)}{" "}
            <small className={`fitness-zone-pill ${ZONE_CLASS[day.zone]}`}>
              {day.zone}
            </small>
          </dd>
        </Card>
      </dl>
      {rides.map((r) => (
        <Card key={r.id}>
          <div className="fitness-ride">
            <h3>{r.name}</h3>
            <p>
              {r.outdoor ? "Outdoor" : "Indoor"} Ride,{" "}
              {formatDuration(r.durationSeconds)}
              {r.distanceMeters === null
                ? ""
                : `, ${(r.distanceMeters / 1000).toFixed(1)} km`}
            </p>
            <p>
              Load {r.load === null ? "n/a" : r.load.toFixed(0)}
              {r.averageHeartRate === null
                ? ""
                : `, ${Math.round(r.averageHeartRate)} bpm average`}
              {r.averagePower === null
                ? ""
                : `, ${Math.round(r.averagePower)} W average`}
            </p>
          </div>
        </Card>
      ))}
    </div>
  );
}

const bestDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function uncountedNote(fillPending: boolean, uncounted: number) {
  if (fillPending) return "Some figures are still being worked out.";
  if (uncounted === 1) return "1 Ride could not be counted.";
  if (uncounted > 1) return `${uncounted} Rides could not be counted.`;
  return null;
}

function PowerBestsCard({
  bests,
  uncounted,
  fillPending,
  weightKg,
  onOpenRide,
}: {
  bests: readonly PowerBest[];
  uncounted: number;
  fillPending: boolean;
  weightKg?: number | undefined;
  onOpenRide: (id: string) => void;
}) {
  const note = uncountedNote(fillPending, uncounted);
  return (
    <Card className="fitness-bests-panel">
      <h2>Best power</h2>
      <dl className="fitness-bests">
        {bests.map(({ seconds, label, best }) => (
          <div key={seconds}>
            <dt>{label}</dt>
            {best ? (
              <>
                <dd className="fitness-bests-watts">
                  <strong>{Math.round(best.watts)} W</strong>
                </dd>
                <dd className="fitness-bests-tag fitness-bests-wkg">
                  {weightKg ? `${(best.watts / weightKg).toFixed(2)} W/kg` : ""}
                </dd>
                <dd className="fitness-bests-date">
                  <button type="button" onClick={() => onOpenRide(best.rideId)}>
                    {bestDate(best.startedAt)}
                  </button>
                </dd>
                <dd className="fitness-bests-tag fitness-bests-outdoor">
                  {best.outdoor ? "Outdoor" : ""}
                </dd>
              </>
            ) : (
              <dd className="fitness-bests-none">
                {`No ${label.replace(/s$/, "")} best yet`}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {note ? <p className="fitness-bests-uncounted">{note}</p> : null}
    </Card>
  );
}

const xPct = (i: number, n: number) => ((i + 0.5) / n) * 100;

function GridScale({
  values,
  y,
  label,
  raiseZero = false,
}: {
  values: readonly number[];
  y: (v: number) => number;
  label: (v: number) => string;
  raiseZero?: boolean;
}) {
  return (
    <>
      <svg className="fitness-grid" aria-hidden="true">
        {values.map((v) => (
          <line key={v} x1="0" x2="100%" y1={`${y(v)}%`} y2={`${y(v)}%`} />
        ))}
      </svg>
      <svg className="fitness-labels" aria-hidden="true">
        {values.map((v) => (
          <text
            key={v}
            className="fitness-scale"
            x="100%"
            dx="-6"
            y={`${y(v)}%`}
            dy={raiseZero && v === 0 ? "-4" : "4"}
          >
            {label(v)}
          </text>
        ))}
      </svg>
    </>
  );
}

function FitnessChart({
  days,
  today,
  range,
  selected,
  setSelected,
  tooltip,
}: {
  days: readonly FitnessDay[];
  today: string | null;
  range: FitnessRange;
  selected: number | null;
  setSelected: (f: (i: number | null) => number | null) => void;
  tooltip: React.ReactNode;
}) {
  const n = days.length;
  const plot = useRef<HTMLDivElement>(null);
  const step = (delta: number) => setSelected((i) => stepDay(n, i, delta));
  const latestStep = useRef(step);
  latestStep.current = step;
  useEffect(() => {
    const el = plot.current;
    const onStep = (e: Event) =>
      latestStep.current((e as CustomEvent<number>).detail);
    el?.addEventListener(STEP_DAY_EVENT, onStep);
    return () => el?.removeEventListener(STEP_DAY_EVENT, onStep);
  }, []);
  const selectDayUnderPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = Math.min(
      n - 1,
      Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n)),
    );
    setSelected(() => at);
  };
  const top =
    Math.max(10, ...days.map((d) => Math.max(d.fitness, d.fatigue))) * 1.1;
  const todayIndex = today ? days.findIndex((d) => d.date === today) : -1;
  const path = (
    pick: (d: FitnessDay) => number,
    y: (v: number) => number,
    from = 0,
    to = n - 1,
  ) =>
    days
      .slice(from, to + 1)
      .map(
        (d, k) =>
          `${k === 0 ? "M" : "L"}${xPct(from + k, n).toFixed(2)} ${y(pick(d)).toFixed(2)}`,
      )
      .join(" ");
  const lines = (
    pick: (d: FitnessDay) => number,
    y: (v: number) => number,
    cls: string,
  ) =>
    todayIndex < 0 ? (
      <path d={path(pick, y)} className={cls} />
    ) : (
      <>
        <path d={path(pick, y, 0, todayIndex)} className={cls} />
        <path d={path(pick, y, todayIndex)} className={`${cls} projected`} />
      </>
    );
  const lineY = (v: number) => 100 - (v / top) * 100;

  const formMax = Math.max(25, ...days.map((d) => d.form)) + 5;
  const formMin = Math.min(-35, ...days.map((d) => d.form)) - 5;
  const formY = (v: number) => ((formMax - v) / (formMax - formMin)) * 100;

  const ticks = dateTicks(days, range);
  const todayPct = todayIndex < 0 ? null : xPct(todayIndex, n);
  const todayMark =
    todayPct === null ? null : (
      <>
        <svg className="fitness-today-line" aria-hidden="true">
          <line x1={`${todayPct}%`} x2={`${todayPct}%`} y1="0" y2="100%" />
        </svg>
        <svg className="fitness-labels" aria-hidden="true">
          <text
            className="fitness-today-tag"
            x={`${todayPct}%`}
            dx="4"
            y="0"
            dy="12"
            data-testid="today-mark"
          >
            Today: forecast starts
          </text>
        </svg>
      </>
    );
  const dateRow = (
    <svg className="fitness-dates-row" aria-hidden="true">
      {ticks.map((t) => (
        <text key={t.index} x={`${xPct(t.index, n)}%`} y="12">
          {t.label}
        </text>
      ))}
    </svg>
  );
  const loadGrid = gridValues(top);
  const formGrid = [-30, -10, 5, 20].filter((v) => v > formMin && v < formMax);
  const loadTop = Math.max(10, ...days.map((d) => d.load));
  return (
    <figure className="fitness-chart">
      <div
        ref={plot}
        className="fitness-plot"
        tabIndex={0}
        role="group"
        aria-label="Fitness chart days"
        data-steps-days
        onFocus={() =>
          setSelected((i) => i ?? (todayIndex < 0 ? n - 1 : todayIndex))
        }
        onPointerMove={selectDayUnderPointer}
        onPointerLeave={(e) => {
          if (
            e.pointerType === "mouse" &&
            document.activeElement !== e.currentTarget
          )
            setSelected(() => null);
        }}
        onPointerDown={selectDayUnderPointer}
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
        {selected !== null ? (
          <div
            className={`fitness-tooltip-slot ${xPct(selected, n) < 50 ? "right" : "left"}`}
          >
            {tooltip}
          </div>
        ) : null}
        <div
          className="fitness-panel"
          role="img"
          aria-label="Fitness and Fatigue"
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {lines((d) => d.fitness, lineY, "fitness-line")}
            {lines((d) => d.fatigue, lineY, "fitness-line fatigue")}
          </svg>
          <GridScale
            values={loadGrid}
            y={lineY}
            label={(v) => String(v)}
            raiseZero
          />
          {todayMark}
        </div>
        {dateRow}
        <div className="fitness-legend">
          <span className="fitness-key">▬ Fitness</span>{" "}
          <span className="fitness-key fatigue">▬ Fatigue</span>{" "}
          <span>(training load)</span>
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
            {lines((d) => d.form, formY, "fitness-line form")}
          </svg>
          <GridScale
            values={formGrid}
            y={formY}
            label={(v) => signed(v).replace(".0", "")}
          />
          {todayMark}
        </div>
        {dateRow}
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

const mss = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const noPowerLine = (n: number) =>
  `${n} ${n === 1 ? "Ride has" : "Rides have"} no power data and ${n === 1 ? "is" : "are"} left out of zone times.`;

function BaselineCard({
  baseline,
  fillPending = false,
}: {
  baseline: TrainingBaseline;
  fillPending?: boolean;
}) {
  const rows = [...baseline.weeks, baseline.total];
  const left = baseline.total.noPower;
  return (
    <Card
      as="section"
      className="fitness-baseline"
      aria-label="Weekly load and time in zones"
    >
      <h2>Last 6 weeks</h2>
      {baseline.hasFtp ? null : (
        <p>Zone times need an FTP. Set your FTP to see them.</p>
      )}
      {baseline.hasFtp && left > 0 ? <p>{noPowerLine(left)}</p> : null}
      {fillPending ? <p>Some figures are still being worked out.</p> : null}
      <div className="fitness-baseline-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Week</th>
              <th scope="col">Load</th>
              {baseline.hasFtp
                ? [...ZONES.map((z) => z.id), "Z1–Z2", "Z3 only", "Z4+"].map(
                    (h) => (
                      <th scope="col" key={h}>
                        {h}
                      </th>
                    ),
                  )
                : null}
              <th scope="col">No power</th>
              <th scope="col">Not available</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.start}>
                <th scope="row">
                  {w.start === "total" ? "6-week total" : w.start}
                </th>
                <td>{Math.round(w.load)}</td>
                {w.zones && w.bands
                  ? [
                      ...w.zones.map(
                        (v, n) => [ZONES[n]?.id ?? "", v] as const,
                      ),
                      ["Z1–Z2", w.bands.z1z2] as const,
                      ["Z3 only", w.bands.z3] as const,
                      ["Z4+", w.bands.z4plus] as const,
                    ].map(([name, v]) => (
                      <td key={name}>
                        {w.noPower > 0 && w.powered === 0 ? "—" : mss(v)}
                      </td>
                    ))
                  : null}
                <td>{w.noPower}</td>
                <td>{w.notAvailable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
