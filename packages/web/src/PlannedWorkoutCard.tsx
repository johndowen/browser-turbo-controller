import { type Library, mainZone, type PlannedWorkout } from "@turbo/core";
import { useState } from "react";
import { PLAN_NOT_SAVED } from "./accountPlans.js";
import { useRiderSettings } from "./accountSettings.js";
import { CreatedWith } from "./CreatedWith.js";
import { Button, Card } from "./components.js";
import { askConfirm } from "./confirm.js";
import { dayLabel, formatDuration } from "./format.js";
import { movePlanTo, type PlanOutcome, planDuration } from "./planning.js";
import { removeRestOfPlan, usePlanToken } from "./RemovePlan.js";
import { Graph } from "./WorkoutsScreen.js";

export const planLoadText = (plan: PlannedWorkout) =>
  plan.load === null ? "Load: set your FTP" : `Load ${Math.round(plan.load)}`;

type PlanHandlers = {
  onMoved?: ((message: string) => void) | undefined;
  onRemoved?: ((message: string) => void) | undefined;
  onFailed?: ((message: string, retry?: () => void) => void) | undefined;
  onChange: () => void;
};

function usePlanActions(
  library: Library,
  date: string,
  { onMoved, onRemoved, onFailed, onChange }: PlanHandlers,
) {
  const move = async (to: string) => {
    if (!to) return;
    const outcome: PlanOutcome = await movePlanTo(
      library,
      date,
      to,
      askConfirm,
    );
    if (outcome.ok) {
      onMoved?.(`Moved to ${dayLabel(to)}`);
      onChange();
    } else if (!outcome.cancelled)
      onFailed?.(
        outcome.message,
        outcome.message === PLAN_NOT_SAVED ? () => void move(to) : undefined,
      );
  };
  const remove = async () => {
    try {
      await library.removePlan(date);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not remove the Plan";
      onFailed?.(
        message,
        message === PLAN_NOT_SAVED ? () => void remove() : undefined,
      );
      return;
    }
    onRemoved?.(`Removed the Planned Workout for ${dayLabel(date)}`);
    onChange();
  };
  const planToken = usePlanToken();
  const removePlan = async () => {
    const outcome = await removeRestOfPlan(date, {
      token: planToken,
      fetcher: fetch,
      ask: askConfirm,
    });
    if (outcome.ok) {
      onRemoved?.(outcome.message);
      onChange();
    } else if (!outcome.cancelled)
      onFailed?.(outcome.message, () => void removePlan());
  };
  return { move, remove, removePlan };
}

export type PlanMenuItemsProps = PlanHandlers & {
  library: Library;
  plan: PlannedWorkout;
  date: string;
  today: string;
};

export function PlanMenuItems({
  library,
  plan,
  date,
  today,
  ...handlers
}: PlanMenuItemsProps) {
  const { move, remove, removePlan } = usePlanActions(library, date, handlers);
  const [moving, setMoving] = useState(false);
  return (
    <>
      <Button compact onClick={() => setMoving((m) => !m)}>
        Move to another day
      </Button>
      {moving ? (
        <label className="plan-move">
          Move to
          <input
            type="date"
            min={today}
            value={date}
            onChange={(e) => void move(e.target.value)}
          />
        </label>
      ) : null}
      <Button compact onClick={() => void remove()}>
        Remove
      </Button>
      {plan.planName ? (
        <Button compact onClick={() => void removePlan()}>
          Remove rest of plan
        </Button>
      ) : null}
    </>
  );
}

export function PlannedWorkoutCard({
  library,
  plan,
  date,
  today,
  onRide,
  onMoved,
  onRemoved,
  onFailed,
  onChange,
  featured = false,
  menu = false,
}: {
  library: Library;
  plan: PlannedWorkout;
  date: string;
  today: string;
  onRide?: ((plan: PlannedWorkout) => void) | undefined;
  onMoved?: ((message: string) => void) | undefined;
  onRemoved?: ((message: string) => void) | undefined;
  onFailed?: ((message: string, retry?: () => void) => void) | undefined;
  onChange: () => void;
  featured?: boolean;
  menu?: boolean;
}) {
  const rider = useRiderSettings(library);
  const seconds = planDuration(plan, rider.thresholdHeartRate);
  const loadWords = planLoadText(plan);
  const zone = mainZone(plan.text, null, rider.thresholdHeartRate);
  const more =
    featured || menu ? (
      <details className="day-menu">
        <summary aria-label={`Move or remove ${plan.name}`}>⋯</summary>
        <div className="day-menu__panel">
          <PlanMenuItems
            library={library}
            plan={plan}
            date={date}
            today={today}
            onMoved={onMoved}
            onRemoved={onRemoved}
            onFailed={onFailed}
            onChange={onChange}
          />
        </div>
      </details>
    ) : null;
  if (featured)
    return (
      <Card as="section" aria-label="Today's workout" className="today-workout">
        <b className="today-workout__name">{plan.name}</b>
        <CreatedWith name={plan.createdWith} />
        <span className="today-workout__facts">{`${seconds === null ? "–" : formatDuration(seconds)} · ${loadWords}`}</span>
        <Graph
          text={plan.text}
          ftp={rider.ftp}
          thresholdHeartRate={rider.thresholdHeartRate}
        />
        {onRide ? (
          <Button
            variant="primary"
            className="today-workout__ride"
            aria-label={`Ride ${plan.name}`}
            onClick={() => onRide(plan)}
          >
            Ride
          </Button>
        ) : null}
        {more}
      </Card>
    );
  return (
    <Card compact>
      <span
        className={
          zone ? "plan-zone-bar" : "plan-zone-bar plan-zone-bar--plain"
        }
        data-zone={zone?.id}
      />
      <b>{plan.name}</b>
      <span>
        {[
          seconds === null ? "–" : formatDuration(seconds),
          loadWords,
          ...(zone ? [zone.name] : []),
        ].join(" · ")}
      </span>
      {onRide && date === today ? (
        <Button aria-label={`Ride ${plan.name}`} onClick={() => onRide(plan)}>
          Ride
        </Button>
      ) : null}
      {more}
    </Card>
  );
}
