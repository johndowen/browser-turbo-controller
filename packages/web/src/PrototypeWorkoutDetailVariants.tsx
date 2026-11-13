// PROTOTYPE, throwaway: four structurally different Workout detail views.
// Mounted by WorkoutsScreen's detail branch when ?variant= is not "current". All actions are the host's real handlers.
import { type Plan, ZONES, type Zone, zoneOf } from "@turbo/core";
import { useState } from "react";
import { Button } from "./components.js";
import { formatDuration } from "./format.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import { targetText, WorkoutGraph } from "./WorkoutGraph.js";
import "./prototypeDetailEditorHelpVariants.css";

export interface ProtoDetailProps {
  item: { id: string; name: string; text: string };
  s: { plan: Plan; load: number | null; durationSeconds: number } | null;
  zone: Zone | null;
  ftp: number | null;
  isStarter: boolean;
  today: string;
  planning: boolean;
  planDate: string;
  setPlanDate: (d: string) => void;
  notice: string | null;
  onBack: () => void;
  onRide: () => void;
  onOpenSettings: () => void;
  onTogglePlan: () => void;
  onPlan: () => void;
  onSaveCopy: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

interface Row {
  i: number;
  label: string;
  rep: string;
  seconds: number;
  target: string;
  zone: Zone | null;
}

function rowsOf(p: ProtoDetailProps): Row[] {
  const plan = p.s?.plan;
  if (!plan) return [];
  return plan.steps.map((st, i) => {
    const slice =
      plan.percent?.slice(
        st.startSeconds,
        st.startSeconds + st.durationSeconds,
      ) ?? [];
    const mean = slice.length
      ? slice.reduce((a, b) => a + b, 0) / slice.length
      : null;
    return {
      i,
      label: st.label || "Step",
      rep: st.repetition ? `${st.repetition.index}/${st.repetition.count}` : "",
      seconds: st.durationSeconds,
      target: targetText(st.target),
      zone: mean === null ? null : (ZONES[zoneOf(mean)] ?? null),
    };
  });
}

const time = (p: ProtoDetailProps) =>
  p.s ? formatDuration(p.s.durationSeconds) : "–";
const load = (p: ProtoDetailProps) =>
  p.s?.load == null ? "–" : String(Math.round(p.s.load));

function primary(p: ProtoDetailProps) {
  return p.ftp === null
    ? { label: "Set your FTP in Settings", run: p.onOpenSettings }
    : { label: "Ride", run: p.onRide };
}

function secondary(p: ProtoDetailProps) {
  return [
    { label: "Plan", run: p.onTogglePlan },
    ...(p.isStarter
      ? [{ label: "Save to Workout Library", run: p.onSaveCopy }]
      : [
          { label: "Edit", run: p.onEdit },
          { label: "Duplicate", run: p.onDuplicate },
          { label: "Delete", run: p.onDelete },
        ]),
  ];
}

function Graph({
  p,
  picked,
  onPick,
}: {
  p: ProtoDetailProps;
  picked: number | null;
  onPick: (i: number) => void;
}) {
  if (!p.s) return <p className="pvx-muted">This Workout cannot be read.</p>;
  return (
    <WorkoutGraph
      plan={p.s.plan}
      percent={p.s.plan.percent ?? []}
      ftp={p.ftp}
      selectedStep={picked}
      onSelectStep={onPick}
    />
  );
}

function PlanRow({ p }: { p: ProtoDetailProps }) {
  return (
    <>
      {p.planning ? (
        <p className="pvx-plan">
          <label>
            Plan for{" "}
            <input
              type="date"
              min={p.today}
              value={p.planDate}
              onChange={(e) => p.setPlanDate(e.target.value)}
            />
          </label>
          <Button onClick={p.onPlan}>Add to Calendar</Button>
        </p>
      ) : null}
      {p.notice ? (
        <p role="status" className="pvx-notice">
          {p.notice}
        </p>
      ) : null}
    </>
  );
}

function Stats({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="pvx-stats">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const zoneRef =
  (z: Zone | null, seconds?: number) => (el: HTMLElement | null) => {
    el?.style.setProperty("--zone", z?.colour ?? "var(--color-bar)");
    if (seconds !== undefined)
      el?.style.setProperty("--grow", String(Math.max(1, seconds / 60)));
  };

function Cockpit(p: ProtoDetailProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const rows = rowsOf(p);
  const go = primary(p);
  return (
    <section className="pvx pvx-d-cockpit" aria-label="Workout detail">
      <div className="pvx-strip">
        <button type="button" className="pvx-link" onClick={p.onBack}>
          ← Workouts
        </button>
        <span className="pvx-strip__gap" />
        {secondary(p).map((a) => (
          <button
            type="button"
            key={a.label}
            className="pvx-link"
            onClick={a.run}
          >
            {a.label}
          </button>
        ))}
      </div>
      <span className="pvx-eyebrow">{p.zone?.name ?? "Workout"}</span>
      <h1 className="pvx-huge">{p.item.name}</h1>
      <div className="pvx-d-cockpit__graph">
        <Graph p={p} picked={picked} onPick={setPicked} />
      </div>
      <div className="pvx-d-cockpit__row">
        <Stats
          rows={[
            ["Time", time(p)],
            ["Load", load(p)],
            ["Steps", String(rows.length)],
          ]}
        />
        <button type="button" className="pvx-go" onClick={go.run}>
          {go.label}
        </button>
      </div>
      <PlanRow p={p} />
      <div className="pvx-blocks">
        {rows.map((r) => (
          <button
            type="button"
            key={r.i}
            className="pvx-block"
            aria-pressed={picked === r.i}
            ref={zoneRef(r.zone, r.seconds)}
            onClick={() => setPicked(r.i)}
          >
            <strong>{formatDuration(r.seconds)}</strong>
            <span>{r.target}</span>
            <small>
              {r.label} {r.rep}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}

function Log(p: ProtoDetailProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const rows = rowsOf(p);
  const peak = p.s?.plan.percent?.length
    ? Math.round(Math.max(...p.s.plan.percent))
    : null;
  const go = primary(p);
  return (
    <article className="pvx pvx-d-log" aria-label="Workout detail">
      <button type="button" className="pvx-link" onClick={p.onBack}>
        ← Back to Workouts
      </button>
      <h1>{p.item.name}</h1>
      <figure className="pvx-d-log__figure">
        <Graph p={p} picked={picked} onPick={setPicked} />
        <figcaption>Fig. 1. Target power over time.</figcaption>
      </figure>
      <p className="pvx-lede">
        {p.s ? (
          <>
            {p.isStarter ? "A Starter Workout" : "One of your Workouts"}:{" "}
            {rows.length} {rows.length === 1 ? "Step" : "Steps"} over{" "}
            <b>{time(p)}</b>
            {p.zone ? (
              <>
                , mostly <b>{p.zone.name}</b>
              </>
            ) : null}
            {peak !== null ? (
              <>
                , peaking at <b>{peak}%</b> of FTP
              </>
            ) : null}
            {p.s.load === null ? (
              ". Set your FTP to see its Load."
            ) : (
              <>
                , for a Load of <b>{load(p)}</b> at your FTP of {p.ftp} W.
              </>
            )}
          </>
        ) : (
          "This Workout cannot be read."
        )}
      </p>
      <h2>Steps</h2>
      <table className="pvx-table">
        <thead>
          <tr>
            <th className="pvx-num">#</th>
            <th>Step</th>
            <th className="pvx-num">Duration</th>
            <th className="pvx-num">Target</th>
            <th>Zone</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.i} aria-selected={picked === r.i}>
              <td className="pvx-num">{r.i + 1}</td>
              <td>
                <button type="button" onClick={() => setPicked(r.i)}>
                  {r.label} {r.rep}
                </button>
              </td>
              <td className="pvx-num">{formatDuration(r.seconds)}</td>
              <td className="pvx-num">{r.target}</td>
              <td>{r.zone?.name ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pvx-d-log__actions">
        <button
          type="button"
          className="pvx-link pvx-link--strong"
          onClick={go.run}
        >
          {go.label}
        </button>
        {secondary(p).map((a) => (
          <button
            type="button"
            key={a.label}
            className="pvx-link"
            onClick={a.run}
          >
            {a.label}
          </button>
        ))}
      </p>
      <PlanRow p={p} />
    </article>
  );
}

function Board(p: ProtoDetailProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const rows = rowsOf(p);
  const go = primary(p);
  return (
    <section className="pvx pvx-d-board" aria-label="Workout detail">
      <header className="pvx-top">
        <button type="button" className="pvx-link" onClick={p.onBack}>
          ← Workouts
        </button>
        <h1>{p.item.name}</h1>
        <div className="pvx-seg" role="toolbar" aria-label="Workout actions">
          <button type="button" className="pvx-seg__main" onClick={go.run}>
            {go.label}
          </button>
          {secondary(p).map((a) => (
            <button
              type="button"
              key={a.label}
              aria-pressed={a.label === "Plan" ? p.planning : undefined}
              onClick={a.run}
            >
              {a.label}
            </button>
          ))}
        </div>
      </header>
      <PlanRow p={p} />
      <div className="pvx-tiles">
        {(
          [
            ["Time", time(p)],
            ["Load", load(p)],
            ["Steps", String(rows.length)],
            ["FTP", p.ftp === null ? "not set" : `${p.ftp} W`],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="pvx-tile">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
        <div className="pvx-tile pvx-tile--zone" ref={zoneRef(p.zone)}>
          <span>Type</span>
          <b>{p.zone?.name ?? "–"}</b>
        </div>
      </div>
      <h2>Steps, sized by duration</h2>
      <div className="pvx-board">
        {rows.map((r) => (
          <button
            type="button"
            key={r.i}
            className="pvx-steptile"
            aria-pressed={picked === r.i}
            ref={zoneRef(r.zone, r.seconds)}
            onClick={() => setPicked(r.i)}
          >
            <small>{r.zone?.id ?? "–"}</small>
            <strong>{r.target}</strong>
            <span>{formatDuration(r.seconds)}</span>
            <small>
              {r.label} {r.rep}
            </small>
          </button>
        ))}
      </div>
      <div className="pvx-tile pvx-tile--graph">
        <Graph p={p} picked={picked} onPick={setPicked} />
      </div>
    </section>
  );
}

function Split(p: ProtoDetailProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const rows = rowsOf(p);
  const sel = picked === null ? undefined : rows[picked];
  const go = primary(p);
  return (
    <section className="pvx pvx-d-split" aria-label="Workout detail">
      <header className="pvx-toolbar">
        <Button compact onClick={p.onBack}>
          Back
        </Button>
        <h1>{p.item.name}</h1>
        {secondary(p).map((a) => (
          <Button compact key={a.label} onClick={a.run}>
            {a.label}
          </Button>
        ))}
        <Button compact variant="primary" onClick={go.run}>
          {go.label}
        </Button>
      </header>
      <PlanRow p={p} />
      <div className="pvx-split">
        <aside className="pvx-split__list">
          <h2>Steps</h2>
          <ol>
            {rows.map((r) => (
              <li key={r.i}>
                <button
                  type="button"
                  aria-current={picked === r.i ? "true" : undefined}
                  onClick={() => setPicked(picked === r.i ? null : r.i)}
                >
                  <i ref={zoneRef(r.zone)} />
                  <span>
                    {r.label} {r.rep}
                  </span>
                  <small>
                    {formatDuration(r.seconds)} · {r.target}
                  </small>
                </button>
              </li>
            ))}
          </ol>
        </aside>
        <div className="pvx-split__detail">
          <Graph p={p} picked={picked} onPick={setPicked} />
          <Stats
            rows={[
              ["Time", time(p)],
              ["Load", load(p)],
              ["Type", p.zone?.name ?? "–"],
            ]}
          />
          <p className="pvx-muted">
            {sel
              ? `Step ${sel.i + 1} of ${rows.length}: ${sel.label} ${sel.rep}, ${formatDuration(sel.seconds)} at ${sel.target}${sel.zone ? ` (${sel.zone.name})` : ""}.`
              : "Select a Step on the left, or a bar in the graph, to highlight it."}
          </p>
        </div>
      </div>
    </section>
  );
}

export function PrototypeWorkoutDetail({
  variant,
  ...p
}: ProtoDetailProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
