import {
  type FitnessDay,
  type Library,
  localDay,
  type StoredWorkout,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { askConfirm } from "./confirm.js";
import { dayLabel } from "./format.js";
import {
  type PlanOutcome,
  type PlanSource,
  planOnDate,
} from "./planning.js";
import "./planning.css";
import { PLAN_NOT_SAVED } from "./accountPlans.js";
import { useRiderSettings } from "./accountSettings.js";
import { Button, Card } from "./components.js";
import { WorkoutPicker } from "./WorkoutsScreen.js";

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
  initialPickQuery = "",
  accountWorkouts = [],
}: {
  accountWorkouts?: readonly StoredWorkout[];
  library: Library;
  onChange: () => void;
  today?: string;
  initialPickDate?: string | null;
  initialPickQuery?: string;
}) {
  const rider = useRiderSettings(library);
  const [pickDate, setPickDate] = useState<string | null>(initialPickDate);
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

  const body = (
    <>
      {message ? <p role="status">{message}</p> : null}
      {retry && message === PLAN_NOT_SAVED ? (
        <Button onClick={retry}>Try again</Button>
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
          <label className="plan-move">
            Day
            <input
              type="date"
              min={today}
              value={pickDate}
              onChange={(e) => {
                const v = e.target.value;
                if (v !== "" && v >= today) setPickDate(v);
              }}
            />
          </label>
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
    </>
  );
  return (
    <section
      className="plan-calendar"
      aria-label="Plan a Workout"
      ref={sectionRef}
      hidden={!pickDate && !message}
    >
      {body}
    </section>
  );
}
