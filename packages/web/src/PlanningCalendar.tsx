import {
  type FitnessDay,
  type FitnessInput,
  type Library,
  localDay,
  type PlannedWorkout,
  type RideSummary,
  type StoredWorkout,
  trainingCalendar,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { askConfirm } from "./confirm.js";
import { FtpTestMark } from "./FtpTestMark.js";
import { dayLabel } from "./format.js";
import { PlannedWorkoutCard } from "./PlannedWorkoutCard.js";
import {
  canPlanDay,
  type PlanOutcome,
  type PlanSource,
  planOnDate,
} from "./planning.js";
import { NotRiddenCard, percentText, WeekPlanSummary } from "./planStatus.js";
import "./planning.css";
import { PLAN_NOT_REMOVED, PLAN_NOT_SAVED } from "./accountPlans.js";
import { useRiderSettings } from "./accountSettings.js";
import { Button, Card } from "./components.js";
import { WorkoutPicker } from "./WorkoutsScreen.js";

const WEEKS = 3;

export function accountProjected(
  days: readonly FitnessDay[] | undefined,
  plans: readonly { date: string; load: number | null }[],
  weekStart: string,
) {
  const last = days?.[days.length - 1];
  if (!last) return null;
  const loads = new Map<string, number>();
  for (const p of plans)
    if (p.date > last.date)
      loads.set(p.date, (loads.get(p.date) ?? 0) + (p.load ?? 0));
  const keepFitness = Math.exp(-1 / 42);
  const keepFatigue = Math.exp(-1 / 7);
  const end = new Date(`${weekStart}T00:00:00`);
  end.setDate(end.getDate() + 6);
  const endKey = localDay(end.getTime());
  if (endKey <= last.date) return null;
  let fitness = last.fitness;
  let fatigue = last.fatigue;
  const cursor = new Date(`${last.date}T00:00:00`);
  let form = fitness - fatigue;
  for (;;) {
    cursor.setDate(cursor.getDate() + 1);
    const date = localDay(cursor.getTime());
    const load = loads.get(date) ?? 0;
    form = fitness - fatigue;
    fitness = fitness * keepFitness + load * (1 - keepFitness);
    fatigue = fatigue * keepFatigue + load * (1 - keepFatigue);
    if (date >= endKey) break;
  }
  return { fitness, fatigue, form };
}

export function PlanningCalendar({
  library,
  onChange,
  today = localDay(Date.now()),
  initialPickDate = null,
  initialOpen = false,
  initialPickQuery = "",
  rides = [],
  start,
  signedIn = false,
  accountDays,
  onRide,
  onOpenSettings,
  accountWorkouts = [],
}: {
  accountWorkouts?: readonly StoredWorkout[];
  library: Library;
  onChange: () => void;
  today?: string;
  initialPickDate?: string | null;
  initialOpen?: boolean;
  initialPickQuery?: string;
  rides?: readonly RideSummary[];
  start?: FitnessInput["start"];
  signedIn?: boolean;
  accountDays?: readonly FitnessDay[] | undefined;
  onRide?: ((plan: PlannedWorkout) => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
}) {
  const rider = useRiderSettings(library);
  const [pickDate, setPickDate] = useState<string | null>(initialPickDate);
  const [open, setOpen] = useState(initialOpen || initialPickDate !== null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (initialPickDate !== null)
      sectionRef.current?.scrollIntoView?.({ block: "start" });
  }, [initialPickDate]);
  const [message, setMessage] = useState<string | null>(null);
  const finish = (outcome: PlanOutcome, done: string) => {
    if (outcome.ok) {
      setMessage(done);
      onChange();
    } else if (!outcome.cancelled) setMessage(outcome.message);
  };
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const plan = async (date: string, source: PlanSource) => {
    setRetry(null);
    setMessage("Saving…");
    const outcome = await planOnDate(library, date, source, askConfirm);
    setPickDate(null);
    if (!outcome.ok && outcome.cancelled) setMessage(null);
    if (!outcome.ok && !outcome.cancelled && outcome.message === PLAN_NOT_SAVED)
      setRetry(() => () => void plan(date, source));
    finish(outcome, `Planned for ${dayLabel(date)}`);
  };

  const { horizon } = trainingCalendar({
    rides,
    plans: library.plans,
    today,
    start,
    horizonWeeks: WEEKS,
  });
  const ridden = new Set(rides.map((r) => localDay(r.startedAt)));
  const firstFuturePlan = library.plans
    .map((p) => p.date)
    .filter((d) => d >= today && !ridden.has(d))
    .sort()[0];
  const body = (
    <>
      {message ? <p role="status">{message}</p> : null}
      {retry && (message === PLAN_NOT_SAVED || message === PLAN_NOT_REMOVED) ? (
        <Button onClick={retry}>Try again</Button>
      ) : null}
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
          <WorkoutPicker
            library={library}
            ftp={rider.ftp ?? null}
            initialQuery={initialPickQuery}
            accountWorkouts={accountWorkouts}
            onPick={(source) => void plan(pickDate, source)}
          />
          <Button onClick={() => setPickDate(null)}>Cancel</Button>
        </Card>
      ) : null}
      {[...horizon].reverse().map((week) => {
        return (
          <div key={week.weekStart}>
            {week.projection || signedIn ? (
              <WeekPlanSummary
                week={
                  week.projection && !signedIn
                    ? week.projection
                    : {
                        weekStart: week.weekStart,
                        plannedLoad: week.projection?.plannedLoad ?? 0,
                        riddenLoad: week.projection?.riddenLoad ?? 0,
                        projected:
                          firstFuturePlan !== undefined &&
                          firstFuturePlan <=
                            (week.days[6]?.date ?? week.weekStart)
                            ? accountProjected(
                                accountDays,
                                library.plans,
                                week.weekStart,
                              )
                            : null,
                      }
                }
                projected={week.isProjected}
              />
            ) : null}
            <div className="plan-week">
              {week.days.map((link) => {
                const date = link.date;
                const p = link.plan;
                return (
                  <div
                    className={
                      date < today ? "plan-day plan-day-past" : "plan-day"
                    }
                    key={date}
                  >
                    <div className="plan-day-name">{dayLabel(date)}</div>
                    <FtpTestMark date={date} />
                    {link.status === "achieved" ? (
                      <p className="plan-muted">
                        Ridden
                        {percentText(link) ? ` · ${percentText(link)}` : ""}
                      </p>
                    ) : link.status === "not ridden" ? (
                      <NotRiddenCard name={p?.name ?? ""} />
                    ) : p ? (
                      <PlannedWorkoutCard
                        menu
                        library={library}
                        plan={p}
                        date={date}
                        today={today}
                        onRide={onRide}
                        onMoved={setMessage}
                        onRemoved={setMessage}
                        onFailed={(m, again) => {
                          setMessage(m);
                          setRetry(again ? () => again : null);
                        }}
                        onChange={onChange}
                      />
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
    <section
      className="plan-calendar"
      aria-label="Plan ahead"
      ref={sectionRef}
      hidden={!open}
    >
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
