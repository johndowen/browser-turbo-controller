// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import { QueryClientContext } from "@tanstack/react-query";
import { type ReactNode, useContext, useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import { rideBestsLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { riderSettings, useAccountSettings } from "./accountSettings.js";
import { energyText } from "./energySetting.js";
import type { RideCommands, WaitingRides } from "./waitingRides.js";
import "uplot/dist/uPlot.min.css";
import "./history.css";
import {
  type Analysis,
  BEST_DURATIONS,
  type HeartRateLapStats,
  heartRateZoneSeconds,
  type Library,
  type NewBest,
  newBests,
  type RideBests,
  type RideSummary,
  type RideSyncState,
  type RoutePoint,
  rideBests,
  ZONES,
  zoneOf,
} from "@turbo/core";
import type { CalendarRange } from "./calendarRange.js";
import { Button, EmptyState } from "./components.js";
import { useBack } from "./confirm.js";
import { RideDriftTrend } from "./DriftTrend.js";
import { deleteRideWithApproval } from "./deleteRide.js";
import {
  cardRideName,
  formatClock,
  formatDuration,
  heartRateTargetText,
  rideWhen,
  timeOnTargetText,
} from "./format.js";
import { Icon } from "./icons.js";
import { useInnerPage } from "./innerPage.js";
import { loadAllBests } from "./keptBests.js";
import { type OpenedRide, openRide } from "./openAccountRide.js";
import { RideDebriefPanel } from "./RideDebrief.js";
import { RideDriftPanel } from "./RideDrift.js";
import { nearestIndex, RideMap } from "./RideMap.js";
import { RideMenuMessage } from "./RideMenu.js";
import { RideNumbers } from "./RideNumbers.js";
import { useRideActions } from "./rideActions.js";
import type { AccountRideAnswer } from "./ridesSync.js";
import { SyncDot, syncChipText } from "./SyncDot.js";
import { shownError } from "./storage.js";
import { resolveColour, zoneEdge } from "./zoneColour.js";

const num = (v: number | null, digits = 0) =>
  v === null ? "-" : v.toFixed(digits);
const chartColour = (token: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(token).trim();
const when = (ms: number) => new Date(ms).toLocaleString();

export function DuplicateNote({
  ride,
  rides,
}: {
  ride: RideSummary;
  rides: readonly RideSummary[];
}) {
  if (!ride.possibleDuplicateOf?.length) return null;
  const twins = ride.possibleDuplicateOf.flatMap((id) => {
    const o = rides.find((x) => x.id === id);
    return o ? [when(o.startedAt)] : [];
  });
  return (
    <p className="history-duplicate" role="status">
      Possible duplicate of {twins.join(", ")}. Both are kept.
    </p>
  );
}

export function RideHistory({
  waiting,
  commands,
  library,
  refreshKey,
  onStartRide,
  onOpenChange,
  onChanged,
  accountRange,
  heldRides,
  syncStates,
  downloadRide,
  onRidePlan,
  loadRide,
  loadRideBests,
}: {
  heldRides?: readonly RideSummary[] | undefined;
  syncStates?: ReadonlyMap<string, RideSyncState> | undefined;
  waiting: WaitingRides;
  commands: RideCommands;
  library: Library;
  refreshKey: unknown;
  onStartRide: () => void;
  onOpenChange?: (open: boolean) => void;
  onChanged?: () => void;
  accountRange?: CalendarRange | undefined;
  downloadRide?: ((id: string) => Promise<string[] | null>) | undefined;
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
  loadRide?: ((id: string) => Promise<AccountRideAnswer>) | undefined;
  loadRideBests?: (() => Promise<readonly RideBests[] | null>) | undefined;
}) {
  const [localRides, setRides] = useState<RideSummary[] | null>(null);
  const [open, setOpen] = useState<(OpenedRide & { id: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => onOpenChange?.(open !== null), [open, onOpenChange]);

  const rides = accountRange
    ? [...accountRange.rides, ...(heldRides ?? [])].sort(
        (a, b) => b.startedAt - a.startedAt,
      )
    : localRides;

  useEffect(() => {
    if (accountRange) return;
    waiting.list().then(setRides, (e: unknown) => setError(shownError(e)));
  }, [waiting, refreshKey, version, accountRange]);

  const [bestLines, setBestLines] = useState<ReadonlyMap<string, NewBest[]>>(
    new Map(),
  );
  const accountIds = new Set((accountRange?.rides ?? []).map((r) => r.id));
  const ridesKey = (rides ?? []).map((r) => r.id).join(",");
  useEffect(() => {
    if (!rides) return;
    if (accountRange && loadRideBests) {
      loadRideBests().then(
        (all) =>
          setBestLines(
            new Map((all ?? []).map((b) => [b.id, newBests(all ?? [], b)])),
          ),
        () => undefined,
      );
      return;
    }
    loadAllBests({
      rides,
      accountRides: [],
      read: accountRange
        ? async (id) => {
            if (accountIds.has(id)) return null;
            const local = await waiting.lines(id).catch(() => null);
            return local && local.length > 0 ? local : null;
          }
        : (id) => waiting.lines(id),
    }).then(
      (all) => setBestLines(new Map(all.map((b) => [b.id, newBests(all, b)]))),
      () => undefined,
    );
  }, [ridesKey, waiting, accountRange]);

  const actionsFor = useRideActions(
    waiting,
    library,
    setError,
    downloadRide,
    onRidePlan
      ? {
          onRide: onRidePlan,
          inAccount: (id) => accountIds.has(id),
          ftp: riderSettings(library, {}).ftp,
        }
      : undefined,
  );

  const show = async (
    id: string,
    inAccount: boolean = accountRange?.rides.some((r) => r.id === id) ?? false,
  ) => {
    try {
      const opened = await openRide(waiting, id, loadRide, inAccount);
      setOpen({ id, ...opened });
    } catch (e) {
      setError(shownError(e));
    }
  };

  const remove = async (ride: RideSummary) => {
    const note = await deleteRideWithApproval(
      ride,
      commands.deleteRide,
      library.intervalsCredentials !== null,
    );
    if (note === null) return;
    setNotice(note);
    if (open?.id === ride.id) setOpen(null);
    setRides((list) => list && list.filter((r) => r.id !== ride.id));
    setVersion((v) => v + 1);
    onChanged?.();
  };

  if (open)
    return (
      <AnalysisView
        analysis={open.analysis}
        rideId={open.id}
        noPower={open.noPower}
        syncState={syncStates?.get(open.id)}
        onAccount={accountIds.has(open.id)}
        onBack={() => setOpen(null)}
      />
    );
  return (
    <section className="history">
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {accountRange && loadRide && rides && rides.length > 0 ? (
        <RideDriftTrend onOpen={(id) => void show(id, true)} />
      ) : null}
      {rides && rides.length === 0 ? (
        <EmptyState
          icon={<Icon name="history" />}
          title="No Rides yet"
          actions={
            <Button variant="primary" onClick={onStartRide}>
              Pick a Workout
            </Button>
          }
        >
          Finished Rides appear here. Open the Workout Library, choose a Workout
          and start a Ride.
        </EmptyState>
      ) : null}
      {rides && rides.length > 0 ? (
        <table className="history-rides">
          <thead>
            <tr>
              <th align="left">Date</th>
              <th align="left">Workout</th>
              <th>Duration</th>
              <th>Load</th>
              <th>Planned Load</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rides.map((r) => {
              const { actions, message } = actionsFor(r, () => void show(r.id));
              return (
                <tr key={r.id}>
                  <td>{when(r.startedAt)}</td>
                  <td>
                    {r.name}
                    {syncStates?.has(r.id) || accountIds.has(r.id) ? (
                      <SyncDot
                        state={syncStates?.get(r.id) ?? { kind: "saved" }}
                      />
                    ) : null}
                    <DuplicateNote ride={r} rides={rides} />
                    {(bestLines.get(r.id) ?? []).map((b) => (
                      <p className="history-new-best" key={b.label}>
                        New best: {b.label}, {b.watts} W
                      </p>
                    ))}
                  </td>
                  <td align="right" data-label="Duration">
                    {formatDuration(r.durationSeconds)}
                  </td>
                  <td align="right" data-label="Load">
                    {num(r.load)}
                  </td>
                  <td align="right" data-label="Planned Load">
                    {num(r.plannedLoad)}
                  </td>
                  <td className="history-actions">
                    {actions.map((a) =>
                      a.kind === "button" ? (
                        <span key={a.key}>
                          <button
                            type="button"
                            disabled={a.disabled}
                            onClick={a.run}
                          >
                            {a.label}
                          </button>{" "}
                        </span>
                      ) : a.kind === "link" ? (
                        <span key={a.key}>
                          <a href={a.href} target="_blank" rel="noreferrer">
                            {a.label}
                          </a>{" "}
                        </span>
                      ) : (
                        <span key={a.key}>
                          <span>
                            <Icon name="check" /> {a.label}
                          </span>{" "}
                        </span>
                      ),
                    )}
                    <Button variant="danger" onClick={() => void remove(r)}>
                      Delete…
                    </Button>
                    {message ? <RideMenuMessage message={message} /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

function ZoneList({
  label,
  seconds,
}: {
  label: string;
  seconds: readonly number[];
}) {
  const total = seconds.reduce((sum, s) => sum + s, 0);
  return (
    <ul className="ride-zones-list" aria-label={label}>
      {ZONES.map((zone, i) => {
        if (i >= seconds.length) return null;
        const s = seconds[i] ?? 0;
        const share = total > 0 ? Math.round((s / total) * 100) : 0;
        return (
          <li className="ride-zones-row" key={zone.id}>
            <span className="ride-zones-name">{`${zone.id} ${zone.name}`}</span>{" "}
            <span className="ride-zones-bar" aria-hidden="true">
              <span
                className="ride-zones-fill"
                ref={(el) => {
                  el?.style.setProperty("--zone-share", `${share}%`);
                  el?.style.setProperty("--zone-colour", zone.colour);
                  el?.style.setProperty("--zone-edge", zoneEdge(zone.colour));
                }}
              />
            </span>{" "}
            <span className="ride-zones-time">{formatDuration(s)}</span>{" "}
            <span className="visually-hidden">{`${share}%`}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function HeartRateZonesSection({
  analysis,
  thresholdHeartRate,
}: {
  analysis: Analysis;
  thresholdHeartRate: number | null;
}) {
  const heartRate = analysis.chart.heartRate;
  const seconds = heartRateZoneSeconds(heartRate, thresholdHeartRate);
  const hasHeartRate = heartRate.some((bpm) => bpm !== null);
  let body: ReactNode;
  if (!hasHeartRate) {
    body = <p>No heart rate on this Ride, so no heart-rate zones.</p>;
  } else if (seconds === null) {
    body = (
      <p>Set your threshold heart rate in Settings to see heart-rate zones.</p>
    );
  } else {
    body = <ZoneList label="Time in heart-rate zones" seconds={seconds} />;
  }
  return (
    <>
      <p className="ride-zones-label">Heart rate</p>
      {body}
    </>
  );
}

function ZonesBody({
  analysis,
  powerSeconds,
  thresholdHeartRate,
}: {
  analysis: Analysis;
  powerSeconds: readonly number[];
  thresholdHeartRate: number | null;
}) {
  const hasPower = powerSeconds.reduce((sum, s) => sum + s, 0) > 0;
  const heartRate = analysis.chart.heartRate;
  const hrSeconds = heartRate.some((bpm) => bpm !== null)
    ? heartRateZoneSeconds(heartRate, thresholdHeartRate)
    : null;
  if (!hasPower && hrSeconds === null) return null;
  return (
    <section className="ride-zones-section">
      <h3>Time in zones</h3>
      {hasPower ? (
        <>
          <p className="ride-zones-label">Power</p>
          <ZoneList label="Time in power zones" seconds={powerSeconds} />
        </>
      ) : null}
      {hrSeconds === null ? null : (
        <>
          <p className="ride-zones-label">Heart rate</p>
          <ZoneList label="Time in heart-rate zones" seconds={hrSeconds} />
        </>
      )}
    </section>
  );
}

function AccountZones({
  analysis,
  powerSeconds,
}: {
  analysis: Analysis;
  powerSeconds: readonly number[];
}) {
  const { token } = useAccountAuth();
  const values = useAccountSettings(token);
  const value = values?.thresholdHeartRate;
  return (
    <ZonesBody
      analysis={analysis}
      powerSeconds={powerSeconds}
      thresholdHeartRate={typeof value === "number" ? value : null}
    />
  );
}

function RideZones({
  analysis,
  powerSeconds,
}: {
  analysis: Analysis;
  powerSeconds: readonly number[];
}) {
  const client = useContext(QueryClientContext);
  if (!client)
    return (
      <ZonesBody
        analysis={analysis}
        powerSeconds={powerSeconds}
        thresholdHeartRate={null}
      />
    );
  return <AccountZones analysis={analysis} powerSeconds={powerSeconds} />;
}

const BEST_SHORT: readonly string[] = ["5 s", "1 min", "5 min", "20 min"];

export function RideBestsSection({
  analysis,
  rideId,
  accountRides,
}: {
  analysis: Analysis;
  rideId?: string | undefined;
  accountRides: readonly RideBests[] | null;
}) {
  const { time, power } = analysis.chart;
  const samples = time.flatMap((t, i) => {
    const w = power[i];
    return w === null || w === undefined ? [] : [{ ts: t * 1000, power: w }];
  });
  const hasPower = samples.length > 0;
  const bests = rideBests(samples);
  const marked = new Set(
    hasPower && accountRides
      ? newBests(accountRides, {
          id: rideId ?? "",
          startedAt: analysis.startedAt,
          bests,
          outdoor: false,
        }).map((b) => b.label)
      : [],
  );
  return (
    <section className="ride-bests-section">
      <h3>Your bests</h3>
      {hasPower ? (
        <ul className="ride-bests-list" aria-label="Your bests">
          {BEST_DURATIONS.map(({ label }, k) => {
            const w = bests[k];
            if (w === null || w === undefined) return null;
            return (
              <li className="ride-bests-item" key={label}>
                <span className="ride-bests-label">
                  {BEST_SHORT[k] ?? label}
                </span>{" "}
                <span className="ride-bests-value">{`${Math.round(w)}\u00a0W`}</span>
                {marked.has(label) ? (
                  <>
                    {" "}
                    <span className="ride-bests-new">New best</span>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>No power on this Ride, so no bests.</p>
      )}
    </section>
  );
}

function AccountRideBests({
  analysis,
  rideId,
}: {
  analysis: Analysis;
  rideId?: string | undefined;
}) {
  const client = useContext(QueryClientContext);
  const { token } = useAccountAuth();
  const [all, setAll] = useState<readonly RideBests[] | null>(null);
  useEffect(() => {
    if (!client || !token) return;
    let live = true;
    rideBestsLoader(client, token)().then(
      (v) => {
        if (live) setAll(v);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client, token]);
  return (
    <RideBestsSection analysis={analysis} rideId={rideId} accountRides={all} />
  );
}

function RideBestsOnPage({
  analysis,
  rideId,
}: {
  analysis: Analysis;
  rideId?: string | undefined;
}) {
  const client = useContext(QueryClientContext);
  if (!analysis.chart.power.some((w) => w !== null)) return null;
  if (!client)
    return (
      <RideBestsSection
        analysis={analysis}
        rideId={rideId}
        accountRides={null}
      />
    );
  return <AccountRideBests analysis={analysis} rideId={rideId} />;
}

export function AnalysisView({
  analysis: a,
  rideId,
  figuresId,
  onBack,
  outdoorPanel,
  menu,
  noPower,
  syncState,
  onAccount,
  ride,
}: {
  ride?: RideSummary | undefined;
  onAccount?: boolean | undefined;
  syncState?: RideSyncState | undefined;
  analysis: Analysis;
  noPower?: boolean;
  rideId?: string;
  figuresId?: string | undefined;
  onBack: () => void;
  outdoorPanel?: ReactNode;
  menu?: ReactNode;
}) {
  useBack(onBack);
  useInnerPage(onBack);
  const driftRideId = rideId ?? figuresId;
  const r = a.ridden;
  const p = a.planned;
  const summary = (): ReactNode =>
    syncState ? <p role="status">{syncChipText(syncState)}</p> : null;
  const moreNumbers = (): ReactNode => {
    if (noPower || !r) return null;
    const rows: [string, string][] = [
      ["Duration (ridden)", formatDuration(r.durationSeconds)],
      ["Average power", `${num(r.averagePower)} W`],
      ["Normalized power", `${num(r.normalizedPower)} W`],
      [
        "Work",
        r.averagePower === null
          ? "-"
          : energyText((r.averagePower * r.durationSeconds) / 1000),
      ],
      ["Intensity", num(r.intensityFactor, 2)],
      ["Load", num(r.load)],
    ];
    if (p) {
      rows.push(["Planned Load", num(p.load)]);
      rows.push([
        "Ridden vs planned",
        a.loadDifference === null
          ? "-"
          : `${a.loadDifference >= 0 ? "+" : ""}${a.loadDifference.toFixed(1)}`,
      ]);
    }
    return (
      <dl className="ride-more-numbers">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    );
  };
  const more = moreNumbers();
  const [noRoute, setNoRoute] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [route, setRoute] = useState<readonly RoutePoint[]>([]);
  const mapFirst =
    Boolean(driftRideId && onAccount && a.outdoorLoad) && !noRoute;
  const row = (
    <div className="ride-page-actions">
      <button
        type="button"
        className="ride-page-back"
        aria-label="Back"
        onClick={onBack}
      >
        <Icon name="back" />
      </button>
      {menu}
    </div>
  );
  return (
    <section className="ride-page">
      {mapFirst && driftRideId ? (
        <RideMap
          rideId={driftRideId}
          bar={row}
          onNoRoute={() => setNoRoute(true)}
          at={at}
          onPick={setAt}
          onPoints={setRoute}
        />
      ) : (
        <>
          {row}
          <AnalysisChart analysis={a} at={at} onPick={setAt} route={route} />
        </>
      )}
      <div className="history">
        <p className="ride-page-when">{rideWhen(a.startedAt)}</p>
        <h2 className="ride-page-name">{cardRideName(a.name)}</h2>
        {ride ? <RideNumbers ride={ride} /> : null}
        {summary()}
        {driftRideId ? (
          <RideDebriefPanel rideId={driftRideId} analysis={a} part="summary" />
        ) : null}
        {driftRideId ? <RideDriftPanel rideId={driftRideId} /> : null}
        {a.gaps.length > 0 ? (
          <p>
            Gaps, not counted in the averages:{" "}
            {a.gaps.map((g, i) => (
              <span key={i}>
                {i ? "; " : ""}
                {g.reason === "crash-recovery"
                  ? "crash"
                  : g.reason === "turbo-disconnected"
                    ? "Turbo dropped"
                    : "Paused"}{" "}
                at {formatClock(g.startSecond)} for {formatDuration(g.seconds)}
              </span>
            ))}
            . Elapsed time {formatDuration(a.elapsedSeconds)}.
          </p>
        ) : null}
        {mapFirst ? (
          <AnalysisChart analysis={a} at={at} onPick={setAt} route={route} />
        ) : null}
        {a.groups.length > 0 ? (
          <section className="ride-laps" aria-label="Laps">
            <h3>Laps</h3>
            <ol className="ride-laps-list">
              {a.groups.map((g, i) => (
                <LapItem key={i} group={g} />
              ))}
            </ol>
          </section>
        ) : null}
        <RideZones analysis={a} powerSeconds={r?.zoneSeconds ?? []} />
        <RideBestsOnPage analysis={a} rideId={driftRideId} />
        {driftRideId ? (
          <RideDebriefPanel rideId={driftRideId} analysis={a} part="built" />
        ) : null}
        {more || outdoorPanel ? (
          <details className="ride-more">
            <summary>More numbers</summary>
            {more}
            {outdoorPanel}
          </details>
        ) : null}
      </div>
    </section>
  );
}

type LapFigures = HeartRateLapStats & {
  sampleCount: number;
  averagePower: number | null;
  averageHeartRate: number | null;
  targetAccuracy: number | null;
};

function lapFacts(g: LapFigures, startSecond: number): [string, string][] {
  const onTarget = timeOnTargetText(g.secondsOnTarget);
  const accuracy =
    g.targetAccuracy === null ? null : `${g.targetAccuracy.toFixed(0)}%`;
  const targetHit =
    onTarget === null
      ? accuracy
      : `${heartRateTargetText(g.heartRateTarget)}, ${onTarget}`;
  const facts: [string, string][] = [
    ["Start", formatClock(startSecond)],
    ["Length", formatClock(g.sampleCount)],
  ];
  if (g.averagePower !== null)
    facts.push(["Avg power", `${num(g.averagePower)}\u00a0W`]);
  if (g.averageHeartRate !== null)
    facts.push(["Avg HR", `${num(g.averageHeartRate)}\u00a0bpm`]);
  if (targetHit !== null) facts.push(["Target hit", targetHit]);
  return facts;
}

function LapFacts({ g, startSecond }: { g: LapFigures; startSecond: number }) {
  return (
    <dl className="ride-lap-facts">
      {lapFacts(g, startSecond).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function LapItem({ group: g }: { group: Analysis["groups"][number] }) {
  const [expanded, setExpanded] = useState(false);
  const first = g.laps[0];
  if (!first) return null;
  return (
    <li>
      <p className="ride-lap-name">
        {g.label}
        {g.laps.length === 1 && first.skipped ? " (skipped)" : ""}
      </p>
      <LapFacts g={g} startSecond={first.startSecond} />
      {g.laps.length > 1 ? (
        <>
          <button
            type="button"
            className="ride-lap-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <Icon name={expanded ? "down" : "right"} />
          </button>
          {expanded ? (
            <ol className="ride-laps-sub">
              {g.laps.map((l, i) => (
                <li key={i}>
                  <p className="ride-lap-name">
                    {l.label}
                    {l.skipped ? " (skipped)" : ""}
                  </p>
                  <LapFacts g={l} startSecond={l.startSecond} />
                </li>
              ))}
            </ol>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

type ChartArea = {
  left: number;
  top: number;
  width: number;
  height: number;
};

const ZONE_EDGES = [56, 76, 91, 106, 121, 151];

const readoutText = (
  a: Analysis,
  at: number,
  route: readonly RoutePoint[],
): string => {
  const { time, power, heartRate, target } = a.chart;
  const i = nearestIndex(time, at);
  if (i === -1) return "";
  const parts = [`Time ${formatClock(time[i] ?? 0)}`];
  const w = power[i];
  if (w !== null && w !== undefined) {
    const zone = a.ftp > 0 ? ZONES[zoneOf((w / a.ftp) * 100)] : undefined;
    parts.push(`power ${Math.round(w)} W${zone ? ` in ${zone.id}` : ""}`);
  }
  const t = target[i];
  if (t !== null && t !== undefined) parts.push(`target ${Math.round(t)} W`);
  const hr = heartRate[i];
  if (hr !== null && hr !== undefined)
    parts.push(`heart rate ${Math.round(hr)} bpm`);
  const p =
    route[
      nearestIndex(
        route.map((r) => r.at),
        time[i] ?? 0,
      )
    ];
  if (p && p.speed !== null)
    parts.push(`speed ${Math.round(p.speed * 3.6)} km/h`);
  return parts.join(", ");
};

function AnalysisChart({
  analysis: a,
  at,
  onPick,
  route,
}: {
  analysis: Analysis;
  at: number | null;
  onPick: (at: number) => void;
  route: readonly RoutePoint[];
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<ChartArea | null>(null);
  const [focused, setFocused] = useState(false);
  const [themeKey, setThemeKey] = useState(0);
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeKey((k) => k + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const { time, power, heartRate, target } = a.chart;
    const text = chartColour("--color-muted");
    const axis = {
      stroke: text,
      grid: { stroke: chartColour("--color-track"), width: 1 },
      ticks: { stroke: chartColour("--color-border"), width: 1 },
    };
    const plot = new uPlot(
      {
        width: el.clientWidth || 900,
        height: 320,
        scales: { x: { time: false } },
        legend: { live: false },
        hooks: {
          ready: [
            (u) => {
              const w = wrap.current?.getBoundingClientRect();
              const o = u.over.getBoundingClientRect();
              if (w)
                setArea({
                  left: o.left - w.left,
                  top: o.top - w.top,
                  width: o.width,
                  height: o.height,
                });
            },
          ],
        },
        axes: [
          { ...axis, values: (_u, ticks) => ticks.map((t) => formatClock(t)) },
          { ...axis, label: "W" },
          {
            ...axis,
            side: 1,
            scale: "hr",
            label: "bpm",
            grid: { show: false },
          },
        ],
        series: [
          {
            label: "Time",
            value: (_u, v) => (v === null ? "-" : formatClock(v)),
          },
          {
            label: "Power",
            stroke:
              a.ftp > 0
                ? (u: uPlot) => zoneGradient(u, a.ftp)
                : chartColour("--color-chart-power"),
            width: 3,
            points: { show: false },
            spanGaps: false,
            ...(a.ftp > 0 ? { paths: edgedPaths(a.ftp) } : {}),
          },
          {
            label: "Heart rate",
            stroke: chartColour("--color-chart-hr"),
            width: 1.5,
            scale: "hr",
            spanGaps: false,
          },
          {
            label: "Target",
            stroke: chartColour("--color-chart-target"),
            dash: [6, 4],
            width: 1.5,
            spanGaps: false,
          },
        ],
      },
      [[...time], [...power], [...heartRate], [...target]],
      el,
    );
    return () => {
      plot.destroy();
      setArea(null);
    };
  }, [a, themeKey]);
  const lo = a.chart.time.length > 0 ? Math.floor(a.chart.time[0] ?? 0) : 0;
  const hi =
    a.chart.time.length > 0
      ? Math.ceil(a.chart.time[a.chart.time.length - 1] ?? 0)
      : 0;
  const text = at === null ? null : readoutText(a, at, route);
  useEffect(() => {
    const el = wrap.current;
    if (!el || !area) return;
    const px = (v: number) => `${v}px`;
    el.style.setProperty("--chart-left", px(area.left));
    el.style.setProperty("--chart-top", px(area.top));
    el.style.setProperty("--chart-width", px(area.width));
    el.style.setProperty("--chart-height", px(area.height));
    el.style.setProperty(
      "--chart-mark",
      px(
        area.left +
          (at === null || hi <= lo ? 0 : ((at - lo) / (hi - lo)) * area.width),
      ),
    );
  }, [area, at, lo, hi]);
  return (
    <div
      ref={wrap}
      className={focused ? "history-chart ride-chart-focused" : "history-chart"}
    >
      <div ref={host} />
      {area && hi > lo ? (
        <input
          type="range"
          className="ride-chart-slider"
          aria-label="Point in the Ride"
          min={lo}
          max={hi}
          step={1}
          value={at ?? lo}
          aria-valuetext={text ?? formatClock(lo)}
          onChange={(e) => onPick(Number(e.currentTarget.value))}
          onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
          onBlur={() => setFocused(false)}
        />
      ) : null}
      {area && at !== null && hi > lo ? (
        <span className="ride-chart-mark" aria-hidden="true" />
      ) : null}
      <p className="ride-chart-point">
        {text ??
          "Slide along the chart, or use the arrow keys, to see the numbers at any point."}
      </p>
    </div>
  );
}

function edgedPaths(ftp: number): uPlot.Series.PathBuilder {
  const linear = uPlot.paths?.linear?.();
  return (u, si, i0, i1) => {
    const built = linear ? linear(u, si, i0, i1) : null;
    if (built?.stroke instanceof Path2D) {
      u.ctx.save();
      u.ctx.lineWidth = 5 * (uPlot.pxRatio ?? 1);
      u.ctx.lineJoin = "round";
      u.ctx.strokeStyle = zoneGradient(u, ftp, true);
      u.ctx.stroke(built.stroke);
      u.ctx.restore();
    }
    return built;
  };
}

function zoneGradient(
  u: uPlot,
  ftp: number,
  edge = false,
): string | CanvasGradient {
  const pick = (k: number) => {
    const colour = ZONES[k]?.colour ?? "";
    return resolveColour(edge ? zoneEdge(colour) : colour);
  };
  const fallback = pick(0);
  const { min, max } = u.scales.y ?? {};
  if (
    typeof min !== "number" ||
    typeof max !== "number" ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max <= min
  )
    return fallback;
  const y0 = u.valToPos(min, "y", true);
  const y1 = u.valToPos(max, "y", true);
  if (!Number.isFinite(y0) || !Number.isFinite(y1)) return fallback;
  const g = u.ctx.createLinearGradient(0, y0, 0, y1);
  const off = (w: number) => Math.min(1, Math.max(0, (w - min) / (max - min)));
  g.addColorStop(0, fallback);
  ZONE_EDGES.forEach((p, k) => {
    const o = off((ftp * p) / 100);
    g.addColorStop(o, pick(k) || fallback);
    g.addColorStop(o, pick(k + 1) || fallback);
  });
  g.addColorStop(1, pick(6) || fallback);
  return g;
}
