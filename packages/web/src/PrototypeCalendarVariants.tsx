// PROTOTYPE, throwaway: four structurally different Calendar screens.
// Mounted by CalendarView when ?variant= is not "current". They act through the host's real handlers.
import {
  mainZone,
  type PlannedWorkout,
  parseWorkout,
  planWorkout,
  type RideSummary,
  type TrainingDay,
  type TrainingHorizonWeek,
  type TrainingProjection,
  type TrainingWeek,
  ZONES,
} from "@turbo/core";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "./components.js";
import { dayLabel, formatDuration, weekRangeLabel } from "./format.js";
import { PowerProfile } from "./PowerProfile.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import { canPlanDay, planDuration } from "./planning.js";
import { percentText } from "./planStatus.js";
import "./prototypeCalendarVariants.css";

export interface ProtoCalendarProps {
  today: string;
  ftp: number | null;
  weeks: readonly TrainingWeek[];
  horizon: readonly TrainingHorizonWeek[];
  projectionByWeek: ReadonlyMap<string, TrainingProjection>;
  shownIndex: number;
  setWeekIndex: (i: number) => void;
  onOpenRide: (id: string) => void;
  onPlan: (date: string | null) => void;
  onRidePlan?: ((plan: PlannedWorkout) => void) | undefined;
  onStartRide: () => void;
  onShowList: () => void;
  planner: ReactNode;
  sync: ReactNode;
  error: string | null;
}
type P = ProtoCalendarProps;
type ZoneT = (typeof ZONES)[number];

interface Wk {
  weekStart: string;
  days: readonly TrainingDay[];
  total: TrainingWeek | null;
  proj: TrainingProjection | null;
}

function model(p: P) {
  const wk = (weekStart: string, days: readonly TrainingDay[]): Wk => ({
    weekStart,
    days,
    total: p.weeks.find((w) => w.weekStart === weekStart) ?? null,
    proj: p.projectionByWeek.get(weekStart) ?? null,
  });
  const now = p.horizon[0];
  const thisWeek = wk(now?.weekStart ?? p.today, now?.days ?? []);
  const upcoming = p.horizon.slice(1).map((h) => wk(h.weekStart, h.days));
  const past = p.weeks
    .filter((w) => w.weekStart < thisWeek.weekStart)
    .map((w) => wk(w.weekStart, w.days));
  const todayDay: TrainingDay = thisWeek.days.find(
    (d) => d.date === p.today,
  ) ?? { date: p.today, rides: [], plan: null, status: null, percent: null };
  const nextPlanned =
    [thisWeek, ...upcoming]
      .flatMap((w) => w.days)
      .find((d) => d.status === "planned") ?? null;
  return { thisWeek, upcoming, past, todayDay, nextPlanned };
}

const round = (n: number | null | undefined) =>
  n == null ? "–" : String(Math.round(n));
const one = (n: number) => n.toFixed(1);
const signed = (n: number) => `${n > 0 ? "+" : ""}${one(n)}`;
const km = (m: number | null) =>
  m === null || m === 0 ? "–" : `${(m / 1000).toFixed(1)} km`;
const at = (key: string) => {
  const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const wd = (key: string) =>
  at(key).toLocaleDateString(undefined, { weekday: "short" });
const dom = (key: string) => String(at(key).getDate());
const sum = (xs: readonly (number | null)[]) =>
  xs.reduce<number>((a, b) => a + (b ?? 0), 0);

const dayTime = (d: TrainingDay) =>
  d.rides.length
    ? sum(d.rides.map((r) => r.durationSeconds))
    : d.plan
      ? planDuration(d.plan)
      : null;
const dayLoad = (d: TrainingDay) =>
  d.rides.length ? sum(d.rides.map((r) => r.load)) : (d.plan?.load ?? null);
const timeText = (s: number | null) => (s === null ? "–" : formatDuration(s));

function rideZone(r: RideSummary): ZoneT | null {
  if (r.powerGraph.length === 0) return null;
  const n = ZONES.map(() => 0);
  for (const s of r.powerGraph) n[s.zone] = (n[s.zone] ?? 0) + 1;
  return ZONES[n.indexOf(Math.max(...n))] ?? null;
}
const dayZone = (d: TrainingDay, ftp: number | null): ZoneT | null => {
  const r = d.rides[0];
  return r ? rideZone(r) : d.plan ? mainZone(d.plan.text, ftp) : null;
};
const dayTitle = (d: TrainingDay) =>
  d.rides.length === 1
    ? (d.rides[0]?.name ?? "")
    : d.rides.length > 1
      ? `${d.rides.length} Rides`
      : (d.plan?.name ?? "Nothing planned");
const dayStatus = (d: TrainingDay, today: string) => {
  if (d.rides.length)
    return percentText(d) ? `Ridden · ${percentText(d)}` : "Ridden";
  if (d.status === "planned") return "Planned";
  if (d.status === "not ridden") return "Not ridden";
  return d.date >= today ? "Open" : "No Ride";
};
const when = (d: TrainingDay, today: string) =>
  d.date === today ? `Today · ${dayLabel(d.date)}` : dayLabel(d.date);

function weekFacts(w: Wk) {
  const fit = w.total?.fitness ?? null;
  const projected = w.total?.fitness ? null : (w.proj?.projected ?? null);
  return {
    load: w.total?.load ?? w.proj?.riddenLoad ?? 0,
    planned: w.proj?.plannedLoad ?? 0,
    rides: w.total?.rideCount ?? 0,
    seconds: w.total?.durationSeconds ?? 0,
    meters: w.total?.distanceMeters ?? 0,
    fitness: fit
      ? `Fitness ${one(fit.fitness)} · Form ${signed(fit.form)}`
      : projected
        ? `Projected Fitness ${one(projected.fitness)} · Form ${signed(projected.form)}`
        : "",
  };
}
const weekName = (w: Wk) => {
  const last = w.days[6]?.date;
  return last ? weekRangeLabel(w.weekStart, last) : w.weekStart;
};

function Dot({ colour }: { colour: string | undefined }) {
  return (
    <i
      className="pvc-dot"
      ref={(el) => {
        el?.style.setProperty("background", colour ?? "var(--color-border)");
      }}
    />
  );
}

function Stats({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="pvc-stats">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RideGraph({ ride }: { ride: RideSummary }) {
  const slices = ride.powerGraph;
  if (slices.length === 0) return null;
  const top = Math.max(100, ...slices.map((s) => s.percentOfFtp));
  const w = 100 / slices.length;
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="pvc-graph"
      role="img"
      aria-label="Power over the Ride, coloured by Zone"
    >
      {slices.map((s, i) => {
        const h = (s.percentOfFtp / top) * 24;
        return (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: static slices
            key={i}
            x={i * w}
            y={24 - h}
            width={w + 0.05}
            height={h}
            fill={ZONES[s.zone]?.colour ?? "currentColor"}
          />
        );
      })}
    </svg>
  );
}

function PlanProfile({
  plan,
  ftp,
}: {
  plan: PlannedWorkout;
  ftp: number | null;
}) {
  const parsed = parseWorkout(plan.text);
  if (!parsed.ok) return null;
  const planned = planWorkout(parsed.workout, ftp);
  return (
    <PowerProfile
      plan={planned}
      percent={planned.percent ?? []}
      ftp={ftp}
      colour={mainZone(plan.text, ftp)?.colour ?? "var(--color-accent)"}
    />
  );
}

function DayGraph({ day, ftp }: { day: TrainingDay; ftp: number | null }) {
  const r = day.rides[0];
  if (r) return <RideGraph ride={r} />;
  return day.plan ? <PlanProfile plan={day.plan} ftp={ftp} /> : null;
}

function dayStats(d: TrainingDay, ftp: number | null): [string, string][] {
  if (d.rides.length) {
    const r = d.rides[0];
    return [
      ["Time", timeText(dayTime(d))],
      ["Distance", km(sum(d.rides.map((x) => x.distanceMeters)))],
      ["Load", round(dayLoad(d))],
      ...(d.rides.length === 1 && r
        ? ([
            [
              "Avg power",
              r.averagePower === null ? "–" : `${round(r.averagePower)} W`,
            ],
            [
              "Avg HR",
              r.averageHeartRate === null
                ? "–"
                : `${round(r.averageHeartRate)} bpm`,
            ],
          ] as [string, string][])
        : []),
    ];
  }
  if (d.plan)
    return [
      ["Time", timeText(dayTime(d))],
      ["Load", d.plan.load === null ? "set FTP" : round(d.plan.load)],
      ["Type", mainZone(d.plan.text, ftp)?.name ?? "–"],
    ];
  return [];
}

function DayActions({ day, p }: { day: TrainingDay; p: P }) {
  const plan = day.plan;
  const onRidePlan = p.onRidePlan;
  return (
    <div className="pvc-row">
      {day.rides.map((r, i) => (
        <Button
          key={r.id}
          variant={i === 0 ? "primary" : "secondary"}
          onClick={() => p.onOpenRide(r.id)}
        >
          {day.rides.length > 1 ? `Open ${r.name}` : "Open Ride analysis"}
        </Button>
      ))}
      {day.status === "planned" && plan && onRidePlan ? (
        <Button variant="primary" onClick={() => onRidePlan(plan)}>
          {day.date === p.today ? "Ride now" : "Ride it now"}
        </Button>
      ) : null}
      {canPlanDay(day, p.today) ? (
        <Button
          variant={day.date === p.today ? "secondary" : "primary"}
          onClick={() => p.onPlan(day.date)}
        >
          Plan a Workout
        </Button>
      ) : null}
      {day.date === p.today && day.rides.length === 0 && !plan ? (
        <Button variant="primary" onClick={p.onStartRide}>
          Start a Ride
        </Button>
      ) : null}
    </div>
  );
}

function Extras({ p }: { p: P }) {
  return (
    <div className="pvc-extras">
      {p.error ? <p role="alert">{p.error}</p> : null}
      {p.planner}
      {p.sync}
    </div>
  );
}

function Cockpit(p: P) {
  const m = model(p);
  const [picked, setPicked] = useState<string | null>(null);
  const [older, setOlder] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const all = [m.thisWeek, ...m.upcoming, ...m.past];
  const auto =
    m.todayDay.rides.length || m.todayDay.plan
      ? m.todayDay
      : (m.nextPlanned ?? m.todayDay);
  const day = all.flatMap((w) => w.days).find((d) => d.date === picked) ?? auto;
  const f = weekFacts(m.thisWeek);
  const pick = (date: string) => {
    setPicked(date);
    heroRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };
  const eyebrow =
    picked === null && day.date !== p.today
      ? `Next up · ${dayLabel(day.date)}`
      : when(day, p.today);
  const shelf = (title: string, w: Wk) => {
    const wf = weekFacts(w);
    return (
      <section key={w.weekStart} className="pvc-shelf">
        <h3>
          {title}
          <small>
            {wf.rides
              ? `${wf.rides} Rides · ${formatDuration(wf.seconds)} · `
              : ""}
            Load {round(wf.load)}
            {wf.planned > 0 ? ` of ${round(wf.planned)} planned` : ""}
            {wf.fitness ? ` · ${wf.fitness}` : ""}
          </small>
        </h3>
        <div className="pvc-strip">
          {w.days.map((d) => (
            <button
              type="button"
              key={d.date}
              className="pvc-tile"
              aria-current={d.date === day.date ? "true" : undefined}
              data-today={d.date === p.today ? "" : undefined}
              data-empty={d.rides.length || d.plan ? undefined : ""}
              onClick={() => pick(d.date)}
            >
              <span className="pvc-tile__date">
                {wd(d.date)} <b>{dom(d.date)}</b>
              </span>
              <strong>
                {d.rides.length || d.plan
                  ? dayTitle(d)
                  : canPlanDay(d, p.today)
                    ? "+ Plan"
                    : "–"}
              </strong>
              <span>
                {d.rides.length || d.plan
                  ? `${dayStatus(d, p.today)} · ${timeText(dayTime(d))} · Load ${round(dayLoad(d))}`
                  : ""}
              </span>
              <DayGraph day={d} ftp={p.ftp} />
            </button>
          ))}
        </div>
      </section>
    );
  };
  return (
    <section className="pvc pvc-cockpit">
      <header className="pvc-top">
        <h2>Calendar</h2>
        <Button onClick={p.onShowList}>All Rides</Button>
        <Button onClick={() => p.onPlan(null)}>Plan a Workout</Button>
      </header>
      <article className="pvc-hero" ref={heroRef}>
        <div>
          <span className="pvc-eyebrow">{eyebrow}</span>
          <h1>{dayTitle(day)}</h1>
          <p className="pvc-muted">{dayStatus(day, p.today)}</p>
          <Stats rows={dayStats(day, p.ftp)} />
          <div className="pvc-hero__graph">
            <DayGraph day={day} ftp={p.ftp} />
          </div>
          <DayActions day={day} p={p} />
        </div>
        <div className="pvc-week">
          <span className="pvc-eyebrow">This week · Load</span>
          <p className="pvc-giant">
            {round(f.load)}
            {f.planned > 0 ? <small> / {round(f.planned)}</small> : null}
          </p>
          {f.planned > 0 ? (
            <div className="pvc-bar" aria-hidden="true">
              <b
                ref={(el) => {
                  el?.style.setProperty(
                    "width",
                    `${Math.min(100, (f.load / f.planned) * 100)}%`,
                  );
                }}
              />
            </div>
          ) : null}
          <Stats
            rows={[
              ["Rides", String(f.rides)],
              ["Time", formatDuration(f.seconds)],
              ...(m.thisWeek.total?.fitness
                ? ([
                    ["Fitness", one(m.thisWeek.total.fitness.fitness)],
                    ["Fatigue", one(m.thisWeek.total.fitness.fatigue)],
                    ["Form", signed(m.thisWeek.total.fitness.form)],
                  ] as [string, string][])
                : []),
            ]}
          />
        </div>
      </article>
      {shelf("This week", m.thisWeek)}
      {m.upcoming.map((w) => shelf(weekName(w), w))}
      <Extras p={p} />
      {(older ? m.past : m.past.slice(0, 4)).map((w) => shelf(weekName(w), w))}
      {!older && m.past.length > 4 ? (
        <Button onClick={() => setOlder(true)}>
          Show {m.past.length - 4} older weeks
        </Button>
      ) : null}
    </section>
  );
}

function Log(p: P) {
  const m = model(p);
  const [back, setBack] = useState("4");
  const [ahead, setAhead] = useState("1");
  const [only, setOnly] = useState("all");
  const weeks = [
    ...m.upcoming.slice(0, Number(ahead)).reverse(),
    m.thisWeek,
    ...(back === "all" ? m.past : m.past.slice(0, Number(back))),
  ];
  const onRidePlan = p.onRidePlan;
  return (
    <section className="pvc pvc-log">
      <header className="pvc-top">
        <h2>Calendar</h2>
        <Button variant="primary" onClick={() => p.onPlan(null)}>
          Plan a Workout
        </Button>
      </header>
      <p className="pvc-sentence">
        Show{" "}
        <select
          aria-label="Weeks ahead"
          value={ahead}
          onChange={(e) => setAhead(e.target.value)}
        >
          <option value="0">no weeks</option>
          <option value="1">1 week</option>
          <option value="3">3 weeks</option>
        </select>{" "}
        ahead and{" "}
        <select
          aria-label="Weeks back"
          value={back}
          onChange={(e) => setBack(e.target.value)}
        >
          <option value="4">4 weeks</option>
          <option value="12">12 weeks</option>
          <option value="all">every week</option>
        </select>{" "}
        back, listing{" "}
        <select
          aria-label="Days"
          value={only}
          onChange={(e) => setOnly(e.target.value)}
        >
          <option value="all">every day</option>
          <option value="active">only days with a Ride or plan</option>
        </select>
        . Or read{" "}
        <button type="button" className="pvc-link" onClick={p.onShowList}>
          all Rides as one list
        </button>
        .
      </p>
      <table className="pvc-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Planned</th>
            <th>Ridden</th>
            <th className="pvc-num">Time</th>
            <th className="pvc-num pvc-wide">Distance</th>
            <th className="pvc-num">Load</th>
            <th className="pvc-num pvc-wide">Of plan</th>
          </tr>
        </thead>
        {weeks.map((w) => {
          const f = weekFacts(w);
          return (
            <tbody key={w.weekStart}>
              <tr className="pvc-group">
                <th colSpan={7}>
                  {weekName(w)}
                  {w === m.thisWeek ? <small> this week</small> : null}
                </th>
              </tr>
              {w.days
                .filter((d) => only === "all" || d.rides.length || d.plan)
                .flatMap((d) => {
                  const plan = d.plan;
                  const first = (
                    <>
                      <td
                        className="pvc-day"
                        data-today={d.date === p.today ? "" : undefined}
                      >
                        {dayLabel(d.date)}
                      </td>
                      <td>
                        {plan ? (
                          <>
                            {plan.name}
                            {d.status === "not ridden" ? (
                              <em> not ridden</em>
                            ) : null}
                            {d.status === "planned" && onRidePlan ? (
                              <>
                                {" "}
                                <button
                                  type="button"
                                  className="pvc-link"
                                  aria-label={`Ride ${plan.name}`}
                                  onClick={() => onRidePlan(plan)}
                                >
                                  ride
                                </button>
                              </>
                            ) : null}
                          </>
                        ) : canPlanDay(d, p.today) ? (
                          <button
                            type="button"
                            className="pvc-link"
                            aria-label={`Plan a Workout on ${dayLabel(d.date)}`}
                            onClick={() => p.onPlan(d.date)}
                          >
                            plan…
                          </button>
                        ) : (
                          "–"
                        )}
                      </td>
                    </>
                  );
                  if (d.rides.length === 0)
                    return [
                      <tr key={d.date} className="pvc-unridden">
                        {first}
                        <td>–</td>
                        <td className="pvc-num">
                          {plan ? timeText(dayTime(d)) : ""}
                        </td>
                        <td className="pvc-num pvc-wide" />
                        <td className="pvc-num">
                          {plan ? round(plan.load) : ""}
                        </td>
                        <td className="pvc-num pvc-wide" />
                      </tr>,
                    ];
                  return d.rides.map((r, i) => (
                    <tr key={r.id}>
                      {i === 0 ? (
                        first
                      ) : (
                        <>
                          <td />
                          <td />
                        </>
                      )}
                      <td>
                        <button
                          type="button"
                          className="pvc-ride"
                          onClick={() => p.onOpenRide(r.id)}
                        >
                          {r.name}
                        </button>
                        {r.outdoor ? <em> outdoor</em> : null}
                      </td>
                      <td className="pvc-num">
                        {formatDuration(r.durationSeconds)}
                      </td>
                      <td className="pvc-num pvc-wide">
                        {km(r.distanceMeters)}
                      </td>
                      <td className="pvc-num">
                        {r.loadSource === "none" ? "–" : round(r.load)}
                      </td>
                      <td className="pvc-num pvc-wide">
                        {i === 0 && d.percent !== null
                          ? `${Math.round(d.percent)}%`
                          : ""}
                      </td>
                    </tr>
                  ));
                })}
              <tr className="pvc-total">
                <td>Week total</td>
                <td>
                  {f.planned > 0 ? `Planned Load ${round(f.planned)}` : ""}
                </td>
                <td>
                  {f.rides} {f.rides === 1 ? "Ride" : "Rides"}
                  {f.fitness ? ` · ${f.fitness}` : ""}
                </td>
                <td className="pvc-num">{formatDuration(f.seconds)}</td>
                <td className="pvc-num pvc-wide">{km(f.meters)}</td>
                <td className="pvc-num">{round(f.load)}</td>
                <td className="pvc-num pvc-wide">
                  {f.planned > 0
                    ? `${Math.round((f.load / f.planned) * 100)}%`
                    : ""}
                </td>
              </tr>
            </tbody>
          );
        })}
      </table>
      <Extras p={p} />
    </section>
  );
}

const PAGE = 4;

function Board(p: P) {
  const m = model(p);
  const onRidePlan = p.onRidePlan;
  const page = p.weeks
    .slice(p.shownIndex, p.shownIndex + PAGE)
    .reverse()
    .map(
      (w): Wk => ({
        weekStart: w.weekStart,
        days: w.days,
        total: w,
        proj: p.projectionByWeek.get(w.weekStart) ?? null,
      }),
    );
  const rows =
    p.shownIndex === 0
      ? [
          ...page.filter((w) => w.weekStart < m.thisWeek.weekStart),
          m.thisWeek,
          ...m.upcoming,
        ]
      : page;
  const head = rows[0]?.days ?? m.thisWeek.days;
  const firstRow = rows[0];
  const lastRow = rows[rows.length - 1];
  return (
    <section className="pvc pvc-board">
      <header className="pvc-top">
        <h2>Calendar</h2>
        <fieldset className="pvc-seg" aria-label="Weeks shown">
          <button
            type="button"
            disabled={p.shownIndex + PAGE >= p.weeks.length}
            onClick={() => p.setWeekIndex(p.shownIndex + PAGE)}
          >
            Older
          </button>
          <button
            type="button"
            aria-pressed={p.shownIndex === 0}
            onClick={() => p.setWeekIndex(0)}
          >
            Now
          </button>
          <button
            type="button"
            disabled={p.shownIndex === 0}
            onClick={() => p.setWeekIndex(Math.max(0, p.shownIndex - PAGE))}
          >
            Newer
          </button>
        </fieldset>
        <Button onClick={p.onShowList}>List</Button>
        <Button variant="primary" onClick={() => p.onPlan(null)}>
          Plan a Workout
        </Button>
      </header>
      {firstRow && lastRow ? (
        <p className="pvc-muted">
          {weekRangeLabel(
            firstRow.weekStart,
            lastRow.days[6]?.date ?? lastRow.weekStart,
          )}
        </p>
      ) : null}
      <div className="pvc-grid">
        {head.map((d) => (
          <div key={d.date} className="pvc-grid__head">
            {wd(d.date)}
          </div>
        ))}
        <div className="pvc-grid__head">Week</div>
        {rows.flatMap((w) => {
          const f = weekFacts(w);
          return [
            ...w.days.map((d) => {
              const plan = d.plan;
              const zone = dayZone(d, p.ftp);
              return (
                <div
                  key={d.date}
                  className="pvc-cell"
                  data-today={d.date === p.today ? "" : undefined}
                  data-past={d.date < p.today ? "" : undefined}
                  data-empty={d.rides.length || plan ? undefined : ""}
                >
                  <span className="pvc-cell__date">
                    <span className="pvc-phone">{wd(d.date)} </span>
                    {dom(d.date) === "1" || d === w.days[0]
                      ? at(d.date).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                        })
                      : dom(d.date)}
                  </span>
                  {d.rides.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      className="pvc-chip"
                      ref={(el) => {
                        el?.style.setProperty(
                          "--zone",
                          rideZone(r)?.colour ?? "var(--color-muted)",
                        );
                      }}
                      onClick={() => p.onOpenRide(r.id)}
                    >
                      <strong>{r.name}</strong>
                      <span>
                        {formatDuration(r.durationSeconds)} · Load{" "}
                        {r.loadSource === "none" ? "–" : round(r.load)}
                      </span>
                      {percentText(d) ? <span>{percentText(d)}</span> : null}
                      <RideGraph ride={r} />
                    </button>
                  ))}
                  {plan && d.status !== "achieved" ? (
                    <button
                      type="button"
                      className="pvc-chip pvc-chip--plan"
                      disabled={d.status !== "planned" || !onRidePlan}
                      aria-label={
                        d.status === "planned"
                          ? `Ride ${plan.name}`
                          : `${plan.name}, not ridden`
                      }
                      ref={(el) => {
                        el?.style.setProperty(
                          "--zone",
                          zone?.colour ?? "var(--color-muted)",
                        );
                      }}
                      onClick={() => onRidePlan?.(plan)}
                    >
                      <strong>{plan.name}</strong>
                      <span>
                        {d.status === "planned" ? "Planned" : "Not ridden"} ·{" "}
                        {timeText(dayTime(d))} · Load {round(plan.load)}
                      </span>
                      {d.status === "planned" && onRidePlan ? (
                        <span className="pvc-chip__go">Ride ▸</span>
                      ) : null}
                    </button>
                  ) : null}
                  {canPlanDay(d, p.today) ? (
                    <button
                      type="button"
                      className="pvc-add"
                      aria-label={`Plan a Workout on ${dayLabel(d.date)}`}
                      onClick={() => p.onPlan(d.date)}
                    >
                      +
                    </button>
                  ) : null}
                </div>
              );
            }),
            <div key={`${w.weekStart}-sum`} className="pvc-cell pvc-sum">
              <span className="pvc-cell__date">Load</span>
              <b>{round(f.load)}</b>
              {f.planned > 0 ? (
                <span>of {round(f.planned)} planned</span>
              ) : null}
              <span>
                {f.rides} {f.rides === 1 ? "Ride" : "Rides"} ·{" "}
                {formatDuration(f.seconds)}
              </span>
              {f.fitness ? <span>{f.fitness}</span> : null}
            </div>,
          ];
        })}
      </div>
      <ul className="pvc-legend" aria-label="Zone colours">
        {ZONES.map((z) => (
          <li key={z.id}>
            <Dot colour={z.colour} />
            {z.name}
          </li>
        ))}
      </ul>
      <Extras p={p} />
    </section>
  );
}

function Split(p: P) {
  const m = model(p);
  const [picked, setPicked] = useState<string | null>(null);
  const ahead = [m.thisWeek, ...m.upcoming]
    .flatMap((w) => w.days)
    .filter(
      (d) =>
        d.date > p.today &&
        (d.plan || d.rides.length || m.thisWeek.days.includes(d)),
    );
  const groups: { title: string; days: TrainingDay[] }[] = [
    { title: "Today", days: [m.todayDay] },
    { title: "Ahead", days: ahead },
    ...[m.thisWeek, ...m.past].map((w) => ({
      title:
        w === m.thisWeek
          ? "Earlier this week"
          : `${weekName(w)} · Load ${round(weekFacts(w).load)}`,
      days: w.days
        .filter((d) => d.date < p.today && (d.rides.length || d.plan))
        .reverse(),
    })),
  ].filter((g) => g.days.length > 0);
  const day =
    groups.flatMap((g) => g.days).find((d) => d.date === picked) ?? m.todayDay;
  const week =
    [m.thisWeek, ...m.upcoming, ...m.past].find((w) => w.days.includes(day)) ??
    m.thisWeek;
  const f = weekFacts(week);
  return (
    <section className="pvc pvc-split">
      <aside className="pvc-split__list">
        <header className="pvc-top">
          <h2>Calendar</h2>
          <Button compact onClick={p.onShowList}>
            List
          </Button>
          <Button compact onClick={() => p.onPlan(null)}>
            Plan
          </Button>
        </header>
        <div className="pvc-split__scroll">
          {groups.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <ul>
                {g.days.map((d) => (
                  <li key={d.date}>
                    <button
                      type="button"
                      aria-current={d.date === day.date ? "true" : undefined}
                      onClick={() => setPicked(d.date)}
                    >
                      <Dot colour={dayZone(d, p.ftp)?.colour} />
                      <span className="pvc-split__date">
                        {wd(d.date)} {dom(d.date)}
                      </span>
                      <span className="pvc-split__name">{dayTitle(d)}</span>
                      <small>
                        {d.rides.length
                          ? round(dayLoad(d))
                          : d.plan
                            ? dayStatus(d, p.today)
                            : ""}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </aside>
      <div className="pvc-split__main">
        <article className="pvc-detail">
          <span className="pvc-eyebrow">{dayStatus(day, p.today)}</span>
          <h1>{when(day, p.today)}</h1>
          {day.rides.map((r) => (
            <section key={r.id} className="pvc-detail__item">
              <h3>
                {r.name}
                {r.outdoor ? <small> Outdoor</small> : null}
              </h3>
              <Stats rows={dayStats({ ...day, rides: [r] }, p.ftp)} />
              <RideGraph ride={r} />
            </section>
          ))}
          {day.plan ? (
            <section className="pvc-detail__item">
              <h3>
                {day.plan.name}
                <small> Planned Workout</small>
              </h3>
              <Stats rows={dayStats({ ...day, rides: [] }, p.ftp)} />
              <PlanProfile plan={day.plan} ftp={p.ftp} />
              {day.status === "planned" ? (
                <p className="pvc-muted">
                  Move or remove it under Plan ahead, below.
                </p>
              ) : null}
            </section>
          ) : null}
          {day.rides.length === 0 && !day.plan ? (
            <p className="pvc-muted">
              {day.date >= p.today
                ? "Nothing planned for this day yet."
                : "No Ride on this day."}
            </p>
          ) : null}
          <DayActions day={day} p={p} />
          <footer className="pvc-detail__week">
            <span className="pvc-eyebrow">Week of {weekName(week)}</span>
            <Stats
              rows={[
                ["Load", round(f.load)],
                ...(f.planned > 0
                  ? ([["Planned", round(f.planned)]] as [string, string][])
                  : []),
                ["Rides", String(f.rides)],
                ["Time", formatDuration(f.seconds)],
              ]}
            />
            {f.fitness ? <p className="pvc-muted">{f.fitness}</p> : null}
          </footer>
        </article>
        <Extras p={p} />
      </div>
    </section>
  );
}

export function PrototypeCalendar({
  variant,
  ...p
}: ProtoCalendarProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
