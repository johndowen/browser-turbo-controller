import {
  type FitnessInput,
  type Library,
  localDay,
  type PlannedWorkout,
  type RideSummary,
  STARTER_WORKOUTS,
  trainingCalendar,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { askConfirm } from "./confirm.js";
import { dayLabel, formatDuration } from "./format.js";
import {
  canPlanDay,
  movePlanTo,
  type PlanOutcome,
  type PlanSource,
  planDuration,
  planOnDate,
} from "./planning.js";
import { NotRiddenCard, percentText, WeekPlanSummary } from "./planStatus.js";
import "./planning.css";
import { Button, Card, Chip, FilterBar } from "./components.js";

const WEEKS = 4;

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
  initialOpen = false,
  rides = [],
  start,
  onRide,
  onOpenSettings,
}: {
  library: Library;
  onChange: () => void;
  today?: string;
  initialPickDate?: string | null;
  /** Starts expanded. Plan ahead is collapsed unless a day is already chosen. */
  initialOpen?: boolean;
  /** Kept Rides; a Ride on a planned date takes the plan's place. */
  rides?: readonly RideSummary[];
  start?: FitnessInput["start"];
  /** Ride a plan, using the plan's own copy of the Workout. */
  onRide?: ((plan: PlannedWorkout) => void) | undefined;
  /** Opens Settings, so a Rider with no FTP can set it. */
  onOpenSettings?: (() => void) | undefined;
}) {
  const [pickDate, setPickDate] = useState<string | null>(initialPickDate);
  const [open, setOpen] = useState(initialOpen || initialPickDate !== null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (initialPickDate !== null)
      sectionRef.current?.scrollIntoView?.({ block: "start" });
  }, [initialPickDate]);
  const [tab, setTab] = useState<"browse" | "library">("browse");
  const [message, setMessage] = useState<string | null>(null);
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

  const { horizon } = trainingCalendar({
    rides,
    plans: library.plans,
    today,
    start,
    horizonWeeks: WEEKS,
  });
  const mine = library.workouts;
  const body = (
    <>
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
      {horizon.map((week) => {
        return (
          <div key={week.weekStart}>
            {week.projection ? (
              <WeekPlanSummary
                week={week.projection}
                projected={week.isProjected}
              />
            ) : null}
            <div className="plan-week">
              {week.days.map((link) => {
                const date = link.date;
                const p = link.plan;
                const seconds = p ? planDuration(p) : null;
                return (
                  <div
                    className={
                      date < today ? "plan-day plan-day-past" : "plan-day"
                    }
                    key={date}
                  >
                    <div className="plan-day-name">{dayLabel(date)}</div>
                    {link.status === "achieved" ? (
                      <p className="plan-muted">
                        Ridden
                        {percentText(link) ? ` · ${percentText(link)}` : ""}
                      </p>
                    ) : link.status === "not ridden" ? (
                      <NotRiddenCard name={p?.name ?? ""} />
                    ) : p ? (
                      <Card compact>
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
                      </Card>
                    ) : canPlanDay(link, today) ? (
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
    </>
  );
  return (
    <section className="plan-calendar" aria-label="Plan ahead" ref={sectionRef}>
      <h3 className="plan-calendar__heading">
        <Button
          className="plan-calendar__toggle"
          aria-expanded={open}
          aria-controls="plan-ahead-body"
          onClick={() => setOpen((o) => !o)}
        >
          <span>Plan ahead</span>
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        </Button>
      </h3>
      {open ? <div id="plan-ahead-body">{body}</div> : null}
    </section>
  );
}
