import {
  type FitnessInput,
  type Library,
  localDay,
  type PlannedWorkout,
  type PlanRide,
  STARTER_WORKOUTS,
} from "@turbo/core";
import { useState } from "react";
import { askConfirm } from "./confirm.js";
import { formatDuration } from "./format.js";
import {
  movePlanTo,
  type PlanOutcome,
  type PlanSource,
  planDuration,
  planOnDate,
} from "./planning.js";
import {
  NotRiddenCard,
  percentText,
  planStatus,
  WeekPlanSummary,
} from "./planStatus.js";
import "./planning.css";
import { Button, Card, Chip, FilterBar } from "./components.js";

const WEEKS = 4;

const parseDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};
const addDays = (key: string, n: number) => {
  const d = parseDate(key);
  d.setDate(d.getDate() + n);
  return localDay(d.getTime());
};
const dayLabel = (key: string) =>
  parseDate(key).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const mondayOf = (key: string) => {
  const dow = (parseDate(key).getDay() + 6) % 7;
  return addDays(key, -dow);
};

/** Plan Load as shown on a card: rounded, or a prompt to set the FTP. */
export const planLoadText = (plan: PlannedWorkout) =>
  plan.load === null ? "Load: set your FTP" : `Load ${Math.round(plan.load)}`;

/**
 * The next weeks as days the Rider can plan on. Tapping a day opens a choice
 * of Workout from Browse or Workout Library; Planned Workouts show as cards that
 * can be moved to another date or removed. No drag and drop.
 */
export function PlanningCalendar({
  library,
  onChange,
  today = localDay(Date.now()),
  initialPickDate = null,
  rides = [],
  start,
  onRide,
  onOpenSettings,
}: {
  library: Library;
  onChange: () => void;
  today?: string;
  initialPickDate?: string | null;
  /** Kept Rides; a Ride on a planned date takes the plan's place. */
  rides?: readonly PlanRide[];
  start?: FitnessInput["start"];
  /** Ride a plan, using the plan's own copy of the Workout. */
  onRide?: ((plan: PlannedWorkout) => void) | undefined;
  /** Opens Settings, so a Rider with no FTP can set it. */
  onOpenSettings?: (() => void) | undefined;
}) {
  const [pickDate, setPickDate] = useState<string | null>(initialPickDate);
  const [tab, setTab] = useState<"browse" | "library">("browse");
  const [message, setMessage] = useState<string | null>(null);
  const first = mondayOf(today);
  const weeks = Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)),
  );

  const finish = (outcome: PlanOutcome, done: string) => {
    if (outcome.ok) {
      setMessage(done);
      onChange();
    } else if (!outcome.cancelled) setMessage(outcome.message);
  };
  const plan = async (date: string, source: PlanSource) => {
    const outcome = await planOnDate(library, date, source, askConfirm);
    setPickDate(null);
    finish(outcome, `Planned for ${dayLabel(date)}`);
  };
  const move = async (from: string, to: string) => {
    if (!to) return;
    finish(
      await movePlanTo(library, from, to, askConfirm),
      `Moved to ${dayLabel(to)}`,
    );
  };
  const remove = async (date: string) => {
    await library.removePlan(date);
    setMessage(`Removed the plan for ${dayLabel(date)}`);
    onChange();
  };

  const { links, projections } = planStatus(library.plans, rides, today, start);
  const mine = library.workouts;
  return (
    <section className="plan-calendar" aria-label="Plan ahead">
      <h3>Plan ahead</h3>
      {message ? <p role="status">{message}</p> : null}
      {library.plans.some((p) => p.load === null) ? (
        <p className="plan-muted" role="note">
          Your FTP is not set, so Planned Workouts have no Load and no percent
          achieved yet. Set your FTP in Settings to see them.{" "}
          {onOpenSettings ? (
            <Button onClick={onOpenSettings}>Set FTP in Settings</Button>
          ) : null}
        </p>
      ) : null}
      {pickDate ? (
        <Card
          as="section"
          className="plan-picker"
          aria-label="Choose a Workout"
        >
          <p>
            <b>Plan {dayLabel(pickDate)}</b>
          </p>
          <FilterBar
            label="Workouts to plan"
            value={tab}
            onChange={setTab}
            options={[
              { value: "browse", label: "Browse" },
              { value: "library", label: "Workout Library" },
            ]}
          />
          <ul className="plan-choices">
            {tab === "browse"
              ? STARTER_WORKOUTS.map((w) => (
                  <li key={w.id}>
                    <Chip
                      onClick={() =>
                        void plan(pickDate, { kind: "starter", id: w.id })
                      }
                    >
                      {w.name}
                    </Chip>
                  </li>
                ))
              : mine.map((w) => (
                  <li key={w.id}>
                    <Chip
                      onClick={() =>
                        void plan(pickDate, {
                          kind: "saved",
                          name: w.name,
                          text: w.text,
                        })
                      }
                    >
                      {w.name}
                    </Chip>
                  </li>
                ))}
          </ul>
          {tab === "library" && mine.length === 0 ? (
            <p className="plan-muted">
              Workout Library is empty. Choose from Browse.
            </p>
          ) : null}
          <Button onClick={() => setPickDate(null)}>Cancel</Button>
        </Card>
      ) : null}
      {weeks.map((days) => {
        const weekPlan = projections.get(days[0] ?? "");
        return (
          <div key={days[0]}>
            {weekPlan ? (
              <WeekPlanSummary week={weekPlan} today={today} />
            ) : null}
            <div className="plan-week">
              {days.map((date) => {
                const p = library.plans.find((x) => x.date === date);
                const seconds = p ? planDuration(p) : null;
                const link = links.get(date);
                return (
                  <div
                    className={
                      date < today ? "plan-day plan-day-past" : "plan-day"
                    }
                    key={date}
                  >
                    <div className="plan-day-name">{dayLabel(date)}</div>
                    {link?.status === "achieved" ? (
                      <p className="plan-muted">
                        Ridden
                        {percentText(link) ? ` · ${percentText(link)}` : ""}
                      </p>
                    ) : link?.status === "not ridden" ? (
                      <NotRiddenCard name={link.plan.name} />
                    ) : p ? (
                      <div className="plan-card">
                        <b>{p.name}</b>
                        <span>
                          {seconds === null ? "–" : formatDuration(seconds)} ·{" "}
                          {planLoadText(p)}
                        </span>
                        {onRide ? (
                          <Button
                            aria-label={`Ride ${p.name}`}
                            onClick={() => onRide(p)}
                          >
                            Ride
                          </Button>
                        ) : null}
                        <label className="plan-move">
                          Move to
                          <input
                            type="date"
                            min={today}
                            value={date}
                            onChange={(e) => void move(date, e.target.value)}
                          />
                        </label>
                        <Button onClick={() => void remove(date)}>
                          Remove
                        </Button>
                      </div>
                    ) : date >= today ? (
                      <Button
                        compact
                        className="plan-add"
                        aria-label={`Plan a Workout on ${dayLabel(date)}`}
                        onClick={() => {
                          setMessage(null);
                          setPickDate(date);
                        }}
                      >
                        Plan
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
