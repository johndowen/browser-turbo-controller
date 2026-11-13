// PROTOTYPE, throwaway: four structurally different Fitness screens.
// Mounted by FitnessBody (FitnessView.tsx) when ?variant= is not "current". Real series, real range state.
import {
  dayReadout,
  FITNESS_RANGES,
  type FitnessDay,
  type FitnessRange,
  FORM_ZONES,
  type FormZone,
  formZone,
  stepDay,
} from "@turbo/core";
import { type ReactNode, useState } from "react";
import { Button } from "./components.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import "./prototypeFitnessVariants.css";

export interface ProtoFitnessProps {
  series: readonly FitnessDay[] | null;
  days: readonly FitnessDay[];
  today: FitnessDay | null;
  todayZone: FormZone | null;
  range: FitnessRange;
  setRange: (r: FitnessRange) => void;
  enough: boolean;
  minDays: number;
  chart: ReactNode;
  error: string | null;
  onStartRide: () => void;
}

interface P extends ProtoFitnessProps {
  series: readonly FitnessDay[];
  today: FitnessDay;
  todayZone: FormZone;
}

type Metric = "fitness" | "fatigue" | "form" | "load";
type Kind = Metric | "ff";

const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
const ZONE_CLASS: Record<FormZone["name"], string> = {
  "Very fresh": "very-fresh",
  Fresh: "fresh",
  "Grey zone": "grey",
  Optimal: "optimal",
  "High risk": "high-risk",
};
const VERDICT: Record<FormZone["name"], string> = {
  "Very fresh": "Well rested. Stay here long and Fitness starts to fade.",
  Fresh: "A good day for a hard session or a test.",
  "Grey zone": "Neither resting nor building much.",
  Optimal: "Training is building Fitness. Keep going.",
  "High risk": "Fatigue is far ahead of Fitness. Time to rest.",
};
const RANGE_PHRASE: Record<FitnessRange, string> = {
  "6 weeks": "the last 6 weeks",
  "6 months": "the last 6 months",
  "1 year": "the last year",
  all: "all of your history",
};
const fmt = (m: Metric, v: number) =>
  m === "form" ? signed(v) : m === "load" ? v.toFixed(0) : v.toFixed(1);

const xPct = (i: number, n: number) => ((i + 0.5) / n) * 100;
const pathOf = (
  days: readonly FitnessDay[],
  pick: (d: FitnessDay) => number,
  y: (v: number) => number,
) =>
  days
    .map(
      (d, i) =>
        `${i === 0 ? "M" : "L"}${xPct(i, days.length).toFixed(2)} ${y(pick(d)).toFixed(2)}`,
    )
    .join(" ");

function Chart({
  days,
  kind,
  size = "m",
  label,
  sel,
  onSel,
}: {
  days: readonly FitnessDay[];
  kind: Kind;
  size?: "s" | "m" | "l";
  label: string;
  sel: number | null;
  onSel: (i: number | null) => void;
}) {
  const n = days.length;
  if (n === 0) return null;
  const cur = sel === null ? null : Math.min(n - 1, sel);
  const top =
    Math.max(10, ...days.map((d) => Math.max(d.fitness, d.fatigue))) * 1.1;
  const lineY = (v: number) => 100 - (v / top) * 100;
  const formMax = Math.max(25, ...days.map((d) => d.form)) + 5;
  const formMin = Math.min(-35, ...days.map((d) => d.form)) - 5;
  const formY = (v: number) => ((formMax - v) / (formMax - formMin)) * 100;
  const loadTop = Math.max(10, ...days.map((d) => d.load));
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: prototype, chart is keyboard readable
    <div
      className={`pvf-chart pvf-chart--${size}`}
      role="group"
      aria-label={`${label}: press left or right to read a day`}
      tabIndex={0}
      onFocus={() => onSel(cur ?? n - 1)}
      onMouseMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onSel(
          Math.min(
            n - 1,
            Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n)),
          ),
        );
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        if (e.altKey) return;
        e.preventDefault();
        onSel(stepDay(n, cur, e.key === "ArrowLeft" ? -1 : 1));
      }}
    >
      {kind === "form" ? (
        <svg aria-hidden="true">
          {FORM_ZONES.map((z) => {
            const t = Math.max(0, formY(Math.min(z.to, formMax)));
            const b = Math.min(100, formY(Math.max(z.from, formMin)));
            return (
              <g
                key={z.name}
                className={`pvf-band pvf-z-${ZONE_CLASS[z.name]}`}
              >
                <rect x="0" width="100%" y={`${t}%`} height={`${b - t}%`} />
                {size === "s" ? null : (
                  <text x="4" y={`${t}%`} dy="13">
                    {z.name}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      ) : null}
      {kind === "load" ? (
        <svg aria-hidden="true" className="pvf-bars">
          {days.map((d, i) => (
            <rect
              key={d.date}
              x={`${(i / n) * 100}%`}
              width={`${100 / n}%`}
              y={`${100 - (d.load / loadTop) * 100}%`}
              height={`${(d.load / loadTop) * 100}%`}
            />
          ))}
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          {kind === "ff" || kind === "fitness" ? (
            <path
              className="pvf-line pvf-line--fitness"
              d={pathOf(days, (d) => d.fitness, lineY)}
            />
          ) : null}
          {kind === "ff" || kind === "fatigue" ? (
            <path
              className="pvf-line pvf-line--fatigue"
              d={pathOf(days, (d) => d.fatigue, lineY)}
            />
          ) : null}
          {kind === "form" ? (
            <path
              className="pvf-line pvf-line--form"
              d={pathOf(days, (d) => d.form, formY)}
            />
          ) : null}
        </svg>
      )}
      {cur !== null ? (
        <svg aria-hidden="true" className="pvf-cursor">
          <line
            x1={`${xPct(cur, n)}%`}
            x2={`${xPct(cur, n)}%`}
            y1="0"
            y2="100%"
          />
        </svg>
      ) : null}
    </div>
  );
}

function Readout({
  days,
  sel,
}: {
  days: readonly FitnessDay[];
  sel: number | null;
}) {
  const r = sel === null ? undefined : dayReadout(days, sel);
  return (
    <p className="pvf-readout" aria-live="polite">
      {r ? (
        <>
          <strong>{r.date}</strong> Load {r.load.toFixed(0)} · Fitness{" "}
          {r.fitness.toFixed(1)} · Fatigue {r.fatigue.toFixed(1)} · Form{" "}
          {signed(r.form)} ({r.zone})
        </>
      ) : (
        "Hover a chart, or focus it and press left or right, to read a day."
      )}
    </p>
  );
}

function Spark({
  days,
  metric,
}: {
  days: readonly FitnessDay[];
  metric: Metric;
}) {
  const n = days.length;
  if (n === 0) return null;
  const vals = days.map((d) => d[metric]);
  const max = Math.max(...vals);
  const min = metric === "load" ? 0 : Math.min(...vals);
  const span = max - min || 1;
  return (
    <svg
      className={`pvf-spark pvf-spark--${metric}`}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {metric === "load" ? (
        days.map((d, i) => (
          <rect
            key={d.date}
            x={(i / n) * 100}
            width={100 / n}
            y={100 - (d.load / span) * 100}
            height={(d.load / span) * 100}
          />
        ))
      ) : (
        <path
          d={pathOf(
            days,
            (d) => d[metric],
            (v) => 95 - ((v - min) / span) * 90,
          )}
        />
      )}
    </svg>
  );
}

function Short({ p }: { p: P }) {
  return (
    <p className="pvf-note">
      Your first Ride was only {p.series.length}{" "}
      {p.series.length === 1 ? "day" : "days"} ago. Charts need at least{" "}
      {p.minDays} days of history.
    </p>
  );
}

function Legend() {
  return (
    <span className="pvf-legend">
      <span className="pvf-key pvf-key--fitness">▬ Fitness</span>{" "}
      <span className="pvf-key pvf-key--fatigue">▬ Fatigue</span>
    </span>
  );
}

// night = Cockpit: Form is the hero, one full-width chart (the host's real one) beneath.
function Cockpit(p: P) {
  return (
    <section className="pvf pvf-cockpit">
      <article className={`pvf-hero pvf-edge-${ZONE_CLASS[p.todayZone.name]}`}>
        <div className="pvf-hero__form">
          <span className="pvf-eyebrow">Form today</span>
          <strong className="pvf-giant">{signed(p.today.form)}</strong>
          <span className="pvf-hero__zone">{p.todayZone.name}</span>
          <p className="pvf-verdict">{VERDICT[p.todayZone.name]}</p>
        </div>
        <dl className="pvf-hero__pair">
          <div>
            <dt>Fitness</dt>
            <dd>{p.today.fitness.toFixed(1)}</dd>
          </div>
          <div>
            <dt>Fatigue</dt>
            <dd>{p.today.fatigue.toFixed(1)}</dd>
          </div>
        </dl>
      </article>
      {p.enough ? (
        <>
          <div className="pvf-links" role="group" aria-label="Range">
            {FITNESS_RANGES.map((r) => (
              <button
                type="button"
                key={r}
                aria-pressed={p.range === r}
                onClick={() => p.setRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
          {p.chart}
        </>
      ) : (
        <Short p={p} />
      )}
    </section>
  );
}

function weeksOf(days: readonly FitnessDay[]) {
  const weeks: FitnessDay[][] = [];
  for (let end = days.length; end > 0; end -= 7)
    weeks.push(days.slice(Math.max(0, end - 7), end));
  return weeks;
}

// paper = Training log: written summary, sentence control, table of weeks, small charts last.
function Log(p: P) {
  const [sel, setSel] = useState<number | null>(null);
  const first = p.days[0] ?? p.today;
  const total = p.days.reduce((s, d) => s + d.load, 0);
  const rideDays = p.days.filter((d) => d.load > 0);
  const biggest = rideDays.reduce<FitnessDay | null>(
    (b, d) => (b === null || d.load > b.load ? d : b),
    null,
  );
  const weeks = weeksOf(p.days);
  const weekTop = Math.max(
    1,
    ...weeks.map((w) => w.reduce((s, d) => s + d.load, 0)),
  );
  const change = p.today.fitness - first.fitness;
  return (
    <section className="pvf pvf-log">
      <p className="pvf-sentence">
        Show{" "}
        <select
          aria-label="Range"
          value={p.range}
          onChange={(e) => p.setRange(e.target.value as FitnessRange)}
        >
          {FITNESS_RANGES.map((r) => (
            <option key={r} value={r}>
              {RANGE_PHRASE[r]}
            </option>
          ))}
        </select>
        , week by week.
      </p>
      <p className="pvf-summary">
        Today your Fitness is <b>{p.today.fitness.toFixed(1)}</b> and your
        Fatigue is <b>{p.today.fatigue.toFixed(1)}</b>, which puts your Form at{" "}
        <b>{signed(p.today.form)}</b>:{" "}
        <em className={`pvf-mark pvf-z-${ZONE_CLASS[p.todayZone.name]}`}>
          {p.todayZone.name}
        </em>
        . {VERDICT[p.todayZone.name]} Since {first.date} your Fitness has{" "}
        {change >= 0 ? "risen" : "fallen"} by {Math.abs(change).toFixed(1)}{" "}
        (from {first.fitness.toFixed(1)}). You trained on {rideDays.length} of{" "}
        {p.days.length} days for a total Load of {total.toFixed(0)}
        {biggest
          ? `; the biggest day was ${biggest.date} with a Load of ${biggest.load.toFixed(0)}.`
          : "."}
      </p>
      <div className="pvf-scroll">
        <table className="pvf-table">
          <thead>
            <tr>
              <th>Week ending</th>
              <th className="pvf-num">Days ridden</th>
              <th className="pvf-num">Load</th>
              <th className="pvf-col-bar">
                <span className="pvf-sr">Load bar</span>
              </th>
              <th className="pvf-col-spark">Daily</th>
              <th className="pvf-num">Fitness</th>
              <th className="pvf-num">Fatigue</th>
              <th className="pvf-num">Form</th>
              <th>Zone</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => {
              const last = w[w.length - 1];
              if (!last) return null;
              const load = w.reduce((s, d) => s + d.load, 0);
              const zone = formZone(last.form).name;
              return (
                <tr key={last.date}>
                  <td>
                    {last.date}
                    {w.length < 7 ? <small> ({w.length} d)</small> : null}
                  </td>
                  <td className="pvf-num">
                    {w.filter((d) => d.load > 0).length}
                  </td>
                  <td className="pvf-num">{load.toFixed(0)}</td>
                  <td className="pvf-col-bar">
                    <svg className="pvf-hbar" aria-hidden="true">
                      <rect
                        x="0"
                        y="0"
                        height="100%"
                        width={`${(load / weekTop) * 100}%`}
                      />
                    </svg>
                  </td>
                  <td className="pvf-col-spark">
                    <Spark days={w} metric="load" />
                  </td>
                  <td className="pvf-num">{last.fitness.toFixed(1)}</td>
                  <td className="pvf-num">{last.fatigue.toFixed(1)}</td>
                  <td className="pvf-num">{signed(last.form)}</td>
                  <td>
                    <span className={`pvf-mark pvf-z-${ZONE_CLASS[zone]}`}>
                      {zone}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {p.enough ? (
        <>
          <h3>Figures</h3>
          <Readout days={p.days} sel={sel} />
          <div className="pvf-figs">
            <figure>
              <Chart
                days={p.days}
                kind="ff"
                size="s"
                label="Fitness and Fatigue"
                sel={sel}
                onSel={setSel}
              />
              <figcaption>
                Fig. 1. <Legend />
              </figcaption>
            </figure>
            <figure>
              <Chart
                days={p.days}
                kind="form"
                size="s"
                label="Form"
                sel={sel}
                onSel={setSel}
              />
              <figcaption>Fig. 2. Form against its zones</figcaption>
            </figure>
          </div>
        </>
      ) : (
        <Short p={p} />
      )}
    </section>
  );
}

// velodrome = Zone board: stat tiles, coloured Form-zone tile, one chart per tile, segmented range.
function Board(p: P) {
  const [sel, setSel] = useState<number | null>(null);
  const weekAgo = p.series[p.series.length - 8];
  const stats: Metric[] = ["fitness", "fatigue", "form"];
  const counts = FORM_ZONES.map((z) => ({
    zone: z,
    n: p.days.filter((d) => formZone(d.form).name === z.name).length,
  }));
  let acc = 0;
  return (
    <section className="pvf pvf-board">
      <header className="pvf-board__top">
        <fieldset className="pvf-seg" aria-label="Range">
          {FITNESS_RANGES.map((r) => (
            <button
              type="button"
              key={r}
              aria-pressed={p.range === r}
              onClick={() => p.setRange(r)}
            >
              {r}
            </button>
          ))}
        </fieldset>
      </header>
      <div className="pvf-tiles">
        {stats.map((m) => (
          <div key={m} className={`pvf-tile pvf-top-${m}`}>
            <h3>{m[0]?.toUpperCase() + m.slice(1)}</h3>
            <strong>{fmt(m, p.today[m])}</strong>
            <small>
              {weekAgo
                ? `${signed(p.today[m] - weekAgo[m])} in 7 days`
                : "today"}
            </small>
          </div>
        ))}
        <div
          className={`pvf-tile pvf-tile--zone pvf-z-${ZONE_CLASS[p.todayZone.name]}`}
        >
          <h3>Form zone</h3>
          <strong>{p.todayZone.name}</strong>
          <small>{VERDICT[p.todayZone.name]}</small>
          <ol className="pvf-scale" aria-label="Form zones">
            {[...FORM_ZONES].reverse().map((z) => (
              <li
                key={z.name}
                className={`pvf-z-${ZONE_CLASS[z.name]}`}
                aria-current={z.name === p.todayZone.name ? "true" : undefined}
              >
                {z.name}
              </li>
            ))}
          </ol>
        </div>
      </div>
      {p.enough ? (
        <>
          <Readout days={p.days} sel={sel} />
          <div className="pvf-grid">
            <div className="pvf-tile">
              <h3>
                Fitness and Fatigue <Legend />
              </h3>
              <Chart
                days={p.days}
                kind="ff"
                label="Fitness and Fatigue"
                sel={sel}
                onSel={setSel}
              />
            </div>
            <div className="pvf-tile">
              <h3>Form</h3>
              <Chart
                days={p.days}
                kind="form"
                label="Form"
                sel={sel}
                onSel={setSel}
              />
            </div>
            <div className="pvf-tile">
              <h3>Daily Load</h3>
              <Chart
                days={p.days}
                kind="load"
                label="Daily Load"
                sel={sel}
                onSel={setSel}
              />
            </div>
            <div className="pvf-tile">
              <h3>Days in each zone</h3>
              <svg className="pvf-stack" aria-hidden="true">
                {counts.map((c) => {
                  const x = (acc / p.days.length) * 100;
                  acc += c.n;
                  return (
                    <rect
                      key={c.zone.name}
                      className={`pvf-fill-${ZONE_CLASS[c.zone.name]}`}
                      x={`${x}%`}
                      width={`${(c.n / p.days.length) * 100}%`}
                      y="0"
                      height="100%"
                    />
                  );
                })}
              </svg>
              <ul className="pvf-zonecount">
                {counts.map((c) => (
                  <li key={c.zone.name}>
                    <span
                      className={`pvf-mark pvf-z-${ZONE_CLASS[c.zone.name]}`}
                    >
                      {c.zone.name}
                    </span>
                    <b>{c.n}</b>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      ) : (
        <Short p={p} />
      )}
    </section>
  );
}

const METRICS: {
  id: Metric;
  name: string;
  kind: Kind;
  about: string;
}[] = [
  {
    id: "fitness",
    name: "Fitness",
    kind: "fitness",
    about:
      "Your long-term training: a slow-moving average of daily Load over about six weeks. It rises when you train consistently and drifts down when you stop.",
  },
  {
    id: "fatigue",
    name: "Fatigue",
    kind: "fatigue",
    about:
      "Your short-term training: a fast-moving average of daily Load over about a week. Hard days push it up quickly, rest brings it down quickly.",
  },
  {
    id: "form",
    name: "Form",
    kind: "form",
    about:
      "How fresh you are: Fitness against Fatigue. Positive means rested, negative means you are carrying training. The coloured bands are the Form zones.",
  },
  {
    id: "load",
    name: "Daily Load",
    kind: "load",
    about:
      "How much training each day cost. One bar per day; days without a Ride are empty. Fitness and Fatigue are both built from this.",
  },
];

// studio = Split view: metric list with sparklines on the left, the picked metric's big chart on the right.
function Split(p: P) {
  const [picked, setPicked] = useState<Metric>("form");
  const [sel, setSel] = useState<number | null>(null);
  const m = METRICS.find((x) => x.id === picked) ?? METRICS[0]!;
  const vals = p.days.map((d) => d[m.id]);
  const r = sel === null ? undefined : dayReadout(p.days, sel);
  const shown = r ?? p.today;
  return (
    <section className="pvf pvf-split">
      <aside className="pvf-split__list">
        <label className="pvf-range">
          Range{" "}
          <select
            value={p.range}
            onChange={(e) => p.setRange(e.target.value as FitnessRange)}
          >
            {FITNESS_RANGES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <ul>
          {METRICS.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                aria-current={x.id === m.id ? "true" : undefined}
                onClick={() => setPicked(x.id)}
              >
                <span>
                  {x.name}
                  <small>{x.id === "load" ? "today" : "now"}</small>
                </span>
                <Spark days={p.days} metric={x.id} />
                <b>{fmt(x.id, p.today[x.id])}</b>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <article className="pvf-split__detail">
        <span className="pvf-eyebrow">{r ? r.date : "Today"}</span>
        <h1>
          {m.name} <span>{fmt(m.id, shown[m.id])}</span>
          {m.id === "form" ? (
            <small
              className={`pvf-mark pvf-z-${ZONE_CLASS[formZone(shown.form).name]}`}
            >
              {formZone(shown.form).name}
            </small>
          ) : null}
        </h1>
        {p.enough ? (
          <>
            <Chart
              days={p.days}
              kind={m.kind}
              size="l"
              label={m.name}
              sel={sel}
              onSel={setSel}
            />
            <p className="pvf-dates">
              {p.days[0]?.date} to {p.today.date}
            </p>
            <dl className="pvf-stats">
              <div>
                <dt>Lowest</dt>
                <dd>{fmt(m.id, Math.min(...vals))}</dd>
              </div>
              <div>
                <dt>Highest</dt>
                <dd>{fmt(m.id, Math.max(...vals))}</dd>
              </div>
              <div>
                <dt>Average</dt>
                <dd>
                  {fmt(m.id, vals.reduce((s, v) => s + v, 0) / vals.length)}
                </dd>
              </div>
            </dl>
            <Readout days={p.days} sel={sel} />
          </>
        ) : (
          <Short p={p} />
        )}
        <p className="pvf-about">{m.about}</p>
        {m.id === "form" ? (
          <p className="pvf-about">{VERDICT[p.todayZone.name]}</p>
        ) : null}
      </article>
    </section>
  );
}

export function PrototypeFitness({
  variant,
  ...p
}: ProtoFitnessProps & { variant: Exclude<Key, "current"> }) {
  if (p.error) return <p role="alert">{p.error}</p>;
  if (!p.series) return null;
  if (!p.today || !p.todayZone) {
    return (
      <section className={`pvf pvf-empty pvf-empty--${variant}`}>
        <span className="pvf-eyebrow">Fitness</span>
        <strong className="pvf-giant">–</strong>
        <p>
          No Fitness history yet. Finish an Indoor Ride to see your Fitness,
          Fatigue and Form build up.
        </p>
        <Button variant="primary" onClick={p.onStartRide}>
          Pick a Workout
        </Button>
      </section>
    );
  }
  const full: P = {
    ...p,
    series: p.series,
    today: p.today,
    todayZone: p.todayZone,
  };
  if (variant === "night") return <Cockpit {...full} />;
  if (variant === "paper") return <Log {...full} />;
  if (variant === "velodrome") return <Board {...full} />;
  return <Split {...full} />;
}
