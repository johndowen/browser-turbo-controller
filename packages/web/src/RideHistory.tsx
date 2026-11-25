// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import { type ReactNode, useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import { energyText } from "./energySetting.js";
import "uplot/dist/uPlot.min.css";
import "./history.css";
import {
  type Analysis,
  analyseRide,
  deleteConfirmation,
  exportFit,
  type HeartRateLapStats,
  intervalsIcuUploader,
  isOutdoorRideId,
  type Library,
  listRides,
  type RideFileStore,
  type RideSummary,
  remainingCopiesNote,
  rideDeletion,
  uploadRide,
} from "@turbo/core";
import {
  builtInMoments,
  type CoachDelivery,
  clearCoachLog,
  readCoachLog,
} from "./coachLog.js";
import { Button, EmptyState, StatPill } from "./components.js";
import { askConfirm, useBack } from "./confirm.js";
import { deletedRides } from "./deletedRides.js";
import {
  formatClock,
  formatDuration,
  heartRateTargetText,
  timeOnTargetText,
} from "./format.js";
import { Icon } from "./icons.js";
import { isSignedIn } from "./signedIn.js";
import { downloadFile, postToIntervals, shownError } from "./storage.js";
import { syncNow } from "./syncStatus.js";

const num = (v: number | null, digits = 0) =>
  v === null ? "-" : v.toFixed(digits);
const fitName = (ride: RideSummary) =>
  `${ride.name.replace(/[^\w-]+/g, "_")}-${new Date(ride.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.fit`;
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
  rideFiles,
  library,
  refreshKey,
  onStartRide,
  onOpenChange,
  onChanged,
}: {
  rideFiles: RideFileStore;
  library: Library;
  refreshKey: unknown;
  onStartRide: () => void;
  onOpenChange?: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const [rides, setRides] = useState<RideSummary[] | null>(null);
  const [open, setOpen] = useState<{ id: string; analysis: Analysis } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => onOpenChange?.(open !== null), [open, onOpenChange]);

  useEffect(() => {
    listRides(rideFiles).then(setRides, (e: unknown) =>
      setError(shownError(e)),
    );
  }, [rideFiles, refreshKey, version]);

  const show = async (id: string) => {
    try {
      setOpen({ id, analysis: analyseRide(await rideFiles.read(id)) });
    } catch (e) {
      setError(shownError(e));
    }
  };

  const downloadFit = async (ride: RideSummary) => {
    try {
      const bytes = exportFit(await rideFiles.read(ride.id));
      downloadFile(fitName(ride), bytes, "application/octet-stream");
    } catch (e) {
      setError(shownError(e));
    }
  };

  const [uploads, setUploads] = useState<
    Record<string, { text: string; failed: boolean } | "busy">
  >({});
  const upload = async (ride: RideSummary) => {
    setUploads((u) => ({ ...u, [ride.id]: "busy" }));
    let outcome: { text: string; failed: boolean };
    try {
      const result = await uploadRide(
        ride.id,
        await rideFiles.read(ride.id),
        fitName(ride),
        library.intervalsCredentials,
        intervalsIcuUploader(postToIntervals),
        library,
      );
      outcome = result.ok
        ? { text: "Uploaded to intervals.icu.", failed: false }
        : { text: result.message, failed: result.reason !== "duplicate" };
    } catch (e) {
      outcome = {
        text: e instanceof Error ? e.message : String(e),
        failed: true,
      };
    }
    setUploads((u) => ({ ...u, [ride.id]: outcome }));
  };

  const remove = async (ride: RideSummary) => {
    if (
      !(await askConfirm(
        deleteConfirmation(ride.name, when(ride.startedAt), await isSignedIn()),
      ))
    )
      return;
    await rideDeletion({
      store: rideFiles,
      deleted: deletedRides,
      clearTraces: clearCoachLog,
    }).remove(ride.id);
    syncNow();
    setNotice(remainingCopiesNote(library.intervalsCredentials !== null));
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
        onBack={() => setOpen(null)}
      />
    );
  return (
    <section className="history">
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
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
              const uploadState = uploads[r.id];
              const uploadMessage =
                uploadState && uploadState !== "busy" ? uploadState : null;
              return (
                <tr key={r.id}>
                  <td>{when(r.startedAt)}</td>
                  <td>
                    {r.name}
                    <DuplicateNote ride={r} rides={rides} />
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
                    <button type="button" onClick={() => void show(r.id)}>
                      Open
                    </button>{" "}
                    {isOutdoorRideId(r.id) ? null : (
                      <>
                        <button
                          type="button"
                          onClick={() => void downloadFit(r)}
                        >
                          Download .fit
                        </button>{" "}
                        {library.isUploaded(r.id) ? (
                          <span>
                            <Icon name="check" /> Uploaded
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={uploadState === "busy"}
                            onClick={() => void upload(r)}
                          >
                            {uploadState === undefined || uploadState === "busy"
                              ? "Upload to intervals.icu"
                              : "Retry Upload"}
                          </button>
                        )}{" "}
                        <a
                          href="https://www.strava.com/upload/select"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Strava upload page
                        </a>{" "}
                      </>
                    )}
                    <Button variant="danger" onClick={() => void remove(r)}>
                      Delete…
                    </Button>
                    {uploadMessage ? (
                      <div
                        role={uploadMessage.failed ? "alert" : "status"}
                        className={uploadMessage.failed ? "danger" : "success"}
                      >
                        {uploadMessage.text}
                      </div>
                    ) : null}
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

const VOICE_LABEL: Record<CoachDelivery["voice"], string> = {
  clip: "Recorded clip",
  "built-in": "Built-in voice",
  none: "Not spoken",
};

const CLIP_NOTE: Record<CoachDelivery["clip"], string> = {
  played: "",
  missing: " · clip missing",
  failed: " · clip failed",
};

export function CoachLog({ rideId }: { rideId: string }) {
  const [onlyBuiltIn, setOnlyBuiltIn] = useState(false);
  const all = readCoachLog(rideId);
  if (all.length === 0) return null;
  const builtIn = builtInMoments(all);
  const shown = onlyBuiltIn ? builtIn : all;
  return (
    <section className="coach-log" aria-label="What the Coach said">
      <h3>What the Coach said</h3>
      <p>
        {all.length} cues, {builtIn.length} in the built-in voice.
      </p>
      <label>
        <input
          type="checkbox"
          checked={onlyBuiltIn}
          onChange={(e) => setOnlyBuiltIn(e.target.checked)}
        />{" "}
        Only built-in voice
      </label>
      <ul>
        {shown.map((e, i) => (
          <li
            key={i}
            className={
              e.voice === "built-in" ? "coach-log-built-in" : undefined
            }
          >
            <strong>{formatClock(e.seconds)}</strong> {e.text}{" "}
            <small>
              {e.tone ?? "Coach"}
              {" · "}
              {VOICE_LABEL[e.voice]}
              {CLIP_NOTE[e.clip]}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AnalysisView({
  analysis: a,
  rideId,
  onBack,
  outdoorPanel,
}: {
  analysis: Analysis;
  rideId?: string;
  onBack: () => void;
  outdoorPanel?: ReactNode;
}) {
  useBack(onBack);
  const r = a.ridden;
  const p = a.planned;
  return (
    <section className="history">
      <button type="button" onClick={onBack}>
        <Icon name="back" /> Back
      </button>
      <h2>
        {a.name} <small className="history-when">{when(a.startedAt)}</small>
      </h2>
      {outdoorPanel}
      {r ? (
        <div className="stat-pill-row">
          <StatPill
            label="Duration (ridden)"
            value={formatDuration(r.durationSeconds)}
          />
          <StatPill label="Average power" value={`${num(r.averagePower)} W`} />
          <StatPill
            label="Normalized power"
            value={`${num(r.normalizedPower)} W`}
          />
          <StatPill
            label="Work"
            value={
              r.averagePower === null
                ? "-"
                : energyText((r.averagePower * r.durationSeconds) / 1000)
            }
          />
          <StatPill label="IF" value={num(r.intensityFactor, 2)} />
          <StatPill label="Load" value={num(r.load)} />
          <StatPill label="Planned Load" value={p ? num(p.load) : "-"} />
          <StatPill
            label="Ridden vs planned"
            value={
              a.loadDifference === null
                ? "-"
                : `${a.loadDifference >= 0 ? "+" : ""}${a.loadDifference.toFixed(1)}`
            }
          />
        </div>
      ) : (
        <p>Nothing was recorded in this Ride.</p>
      )}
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
      <AnalysisChart analysis={a} />
      {rideId ? <CoachLog rideId={rideId} /> : null}
      <h3>Laps</h3>
      <table>
        <thead>
          <tr>
            <th align="left">Lap</th>
            <th>Start</th>
            <th>Seconds</th>
            <th>Avg power</th>
            <th>Avg HR</th>
            <th>Target hit</th>
          </tr>
        </thead>
        <tbody>
          {a.groups.map((g, i) =>
            g.laps.length > 1 ? (
              <GroupRows key={i} group={g} />
            ) : (
              <tr key={i}>
                <td>
                  {g.label}
                  {g.laps[0]!.skipped ? " (skipped)" : ""}
                </td>
                <td align="right">{formatClock(g.laps[0]!.startSecond)}</td>
                <Cells g={g} />
              </tr>
            ),
          )}
        </tbody>
      </table>
    </section>
  );
}

function Cells({
  g,
}: {
  g: HeartRateLapStats & {
    sampleCount: number;
    averagePower: number | null;
    averageHeartRate: number | null;
    targetAccuracy: number | null;
  };
}) {
  const onTarget = timeOnTargetText(g.secondsOnTarget);
  const accuracy =
    g.targetAccuracy === null ? "-" : `${g.targetAccuracy.toFixed(0)}%`;
  const targetHit =
    onTarget === null
      ? accuracy
      : `${heartRateTargetText(g.heartRateTarget)}, ${onTarget}`;
  return (
    <>
      <td align="right">{g.sampleCount}</td>
      <td align="right">{num(g.averagePower)}</td>
      <td align="right">{num(g.averageHeartRate)}</td>
      <td align="right">{targetHit}</td>
    </>
  );
}

function GroupRows({ group: g }: { group: Analysis["groups"][number] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <tr className="history-group">
        <td>
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            <Icon name={expanded ? "down" : "right"} />
          </button>{" "}
          {g.label}
        </td>
        <td align="right">{formatClock(g.laps[0]!.startSecond)}</td>
        <Cells g={g} />
      </tr>
      {expanded
        ? g.laps.map((l, i) => (
            <tr key={i}>
              <td className="history-lap">
                {l.label}
                {l.skipped ? " (skipped)" : ""}
              </td>
              <td align="right">{formatClock(l.startSecond)}</td>
              <Cells g={l} />
            </tr>
          ))
        : null}
    </>
  );
}

function AnalysisChart({ analysis: a }: { analysis: Analysis }) {
  const host = useRef<HTMLDivElement>(null);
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
            stroke: chartColour("--color-chart-power"),
            width: 1.5,
            spanGaps: false,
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
    return () => plot.destroy();
  }, [a, themeKey]);
  return <div ref={host} className="history-chart" />;
}
