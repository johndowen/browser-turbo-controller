import {
  type Library,
  type PlannedWorkout,
  type RideSummary,
  STARTER_WORKOUTS,
} from "@turbo/core";

export interface ChecklistItem {
  readonly id: "numbers" | "turbo" | "ride";
  readonly label: string;
  readonly done: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The new Rider's steps. Ticks are derived, never stored: numbers from the
 * Profile, the Turbo from a connection made this session or any Ride (a Ride
 * needs a Turbo, real or simulated), the ride from the Rider's Rides.
 */
export function checklist(state: {
  profileSet: boolean;
  turboUsed: boolean;
  rides: readonly RideSummary[];
}): ChecklistItem[] {
  const rode = state.rides.length > 0;
  return [
    { id: "numbers", label: "Set your numbers", done: state.profileSet },
    {
      id: "turbo",
      label: "Connect your Turbo or try the simulated Turbo",
      done: state.turboUsed || rode,
    },
    { id: "ride", label: "Pick a Starter Workout and ride it", done: rode },
  ];
}

/** Total Load of Rides since the Monday of `today`'s week. */
export function weekTotal(
  rides: readonly RideSummary[],
  today: Date = new Date(),
): { rideCount: number; load: number; durationSeconds: number } {
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - ((today.getDay() + 6) % 7),
  ).getTime();
  const week = rides.filter((r) => r.startedAt >= monday);
  return {
    rideCount: week.length,
    load: week.reduce((sum, r) => sum + (r.load ?? 0), 0),
    durationSeconds: week.reduce((sum, r) => sum + r.durationSeconds, 0),
  };
}

export interface NextRide {
  readonly kind: "planned" | "last" | "suggestion";
  readonly name: string;
  readonly text: string;
}

/** Today's Planned Workout, else the last Workout ridden, else a Starter Workout. */
export function nextRide(
  library: Pick<Library, "plans" | "workouts">,
  rides: readonly RideSummary[],
  today: Date = new Date(),
): NextRide {
  const plan: PlannedWorkout | undefined = library.plans.find(
    (p) => p.date === dayKey(today),
  );
  if (plan) return { kind: "planned", name: plan.name, text: plan.text };
  const last = [...rides].sort((a, b) => b.startedAt - a.startedAt)[0];
  const lastWorkout = last
    ? (library.workouts.find((w) => w.name === last.name) ??
      STARTER_WORKOUTS.find((w) => w.name === last.name))
    : undefined;
  if (lastWorkout)
    return { kind: "last", name: lastWorkout.name, text: lastWorkout.text };
  const suggestion =
    STARTER_WORKOUTS.find((w) => w.goal === "Endurance" && w.length === 60) ??
    // biome-ignore lint/style/noNonNullAssertion: the starter set is never empty
    STARTER_WORKOUTS[0]!;
  return { kind: "suggestion", name: suggestion.name, text: suggestion.text };
}
