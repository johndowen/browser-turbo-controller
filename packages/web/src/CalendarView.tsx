import { useEffect, useRef, useState } from "react";
import { analyseRide, buildCalendar, fitnessStart, importFitFiles, type FileImport, type Library, listRides, ZONES, type Analysis, type CalendarWeek, type RideFileStore, type RideSummary, type StartingForm, type WeekFitness } from "@turbo/core";
import { formatDuration } from "./format.js";
import { OutdoorRidePanel, loadSourceText } from "./OutdoorRidePanel.js";
import { AnalysisView } from "./RideHistory.js";
import "./calendar.css";

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
const num = (v: number | null) => (v === null ? "–" : String(Math.round(v)));
const km = (m: number | null) => (m === null ? "–" : `${(m / 1000).toFixed(1)} km`);
const parseDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
const dayLabel = (key: string) => parseDate(key).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const weekLabel = (w: CalendarWeek) => {
  const end = parseDate(w.days[6]!.date);
  return `${parseDate(w.weekStart).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${end.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
};

const importResultText = (r: FileImport) => {
  switch (r.status) {
    case "imported":
      return "Imported";
    case "duplicate":
    case "recorded":
      return `Skipped. ${r.message}`;
    case "failed":
      return `Failed. ${r.message}`;
  }
};

/** Calendar: completed Rides by week, newest first; choosing a card opens its Analysis. */
export function CalendarView({ rideFiles, library, refreshKey, startingForm }: { rideFiles: RideFileStore; library: Library; refreshKey: unknown; startingForm: StartingForm | null }) {
  const [rides, setRides] = useState<RideSummary[] | null>(null);
  const [open, setOpen] = useState<{ id: string; analysis: Analysis } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [results, setResults] = useState<FileImport[] | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRides(rideFiles).then(setRides, (e: unknown) => setError(errorMessage(e)));
  }, [rideFiles, refreshKey, version]);

  const importFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      const read = await Promise.all([...files].map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      setResults(await importFitFiles(read, { ftp: library.ftp, thresholdHeartRate: library.thresholdHeartRate }, rideFiles));
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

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
    return <AnalysisView analysis={open.analysis} onBack={() => setOpen(null)} outdoorPanel={panel} />;
  }
  const weeks = rides ? buildCalendar(rides, undefined, fitnessStart(startingForm)) : [];
  return (
    <section className="calendar">
      <h2>Calendar</h2>
      <p>
        <button type="button" disabled={importing} onClick={() => fileInput.current?.click()}>
          {importing ? "Importing…" : "Import FIT files"}
        </button>
        <input ref={fileInput} type="file" accept=".fit" multiple hidden onChange={(e) => void importFiles(e.target.files)} />
      </p>
      {results ? (
        <ul className="calendar-import-results" aria-label="Import results">
          {results.map((r, i) => (
            <li key={i} role={r.status === "failed" ? "alert" : undefined}>
              <b>{r.name}</b>: {importResultText(r)}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {rides && rides.length === 0 ? <p>No finished Rides yet.</p> : null}
      {weeks.map((w) => (
        <div className="calendar-week" key={w.weekStart}>
          <header className="calendar-week-total">
            <b>{weekLabel(w)}</b>
            <span>{formatDuration(w.durationSeconds)}</span>
            <span>{w.rideCount > 0 && w.distanceMeters === 0 ? "–" : km(w.distanceMeters)}</span>
            <span>Load {Math.round(w.load)}</span>
            <WeekFitnessValues fitness={w.fitness} />
          </header>
          {w.rideCount === 0 ? <p className="calendar-empty">No Rides this week.</p> : null}
          <div className="calendar-days">
            {w.days.map((d) => (
              <div className={d.rides.length ? "calendar-day" : "calendar-day calendar-day-empty"} key={d.date}>
                <div className="calendar-day-name">{dayLabel(d.date)}</div>
                {d.rides.map((r) => (
                  <button type="button" className="calendar-card" key={r.id} onClick={() => void show(r.id)}>
                    <b>{r.name}</b>
                    {r.outdoor ? <span className="calendar-outdoor">Outdoor</span> : null}
                    <PowerGraph ride={r} />
                    <dl>
                      <dt>Time</dt>
                      <dd>{formatDuration(r.durationSeconds)}</dd>
                      <dt>Distance</dt>
                      <dd>{km(r.distanceMeters)}</dd>
                      <dt>Avg power</dt>
                      <dd>{r.averagePower === null ? "–" : `${num(r.averagePower)} W`}</dd>
                      <dt>Avg HR</dt>
                      <dd>{r.averageHeartRate === null ? "–" : `${num(r.averageHeartRate)} bpm`}</dd>
                      <dt>Load</dt>
                      <dd>{r.loadSource === "none" ? "–" : num(r.load)}</dd>
                      <dt>Load source</dt>
                      <dd>{r.outdoor ? loadSourceText(r.loadSource) : "from power"}</dd>
                    </dl>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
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
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="calendar-graph" role="img" aria-label="Power over the Ride, coloured by Zone">
      {slices.map((s, i) => {
        const h = (s.percentOfFtp / top) * 24;
        return <rect key={i} x={i * w} y={24 - h} width={w + 0.05} height={h} fill={ZONES[s.zone]!.colour} />;
      })}
    </svg>
  );
}
