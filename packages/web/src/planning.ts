import {
  type Library,
  type PlannedWorkout,
  parseWorkout,
  planWorkout,
} from "@turbo/core";

/** What the Rider chose to plan: a Starter Workout or the name and text of one of their own. */
export type PlanSource =
  | { readonly kind: "starter"; readonly id: string }
  | { readonly kind: "saved"; readonly name: string; readonly text: string };

export type PlanOutcome =
  | { readonly ok: true; readonly plan: PlannedWorkout }
  | {
      readonly ok: false;
      readonly cancelled: boolean;
      readonly message: string;
    };

type Confirm = (message: string) => Promise<boolean>;

const replaceMessage = (library: Library, date: string) => {
  const existing = library.plans.find((p) => p.date === date);
  return `${date} already has "${existing?.name ?? "a Planned Workout"}". Replace it?`;
};

/** Runs an attempt, asking before it retries with replace over an occupied date. */
async function attemptWithReplace(
  library: Library,
  date: string,
  confirm: Confirm,
  attempt: (replace: boolean) => ReturnType<Library["movePlan"]>,
): Promise<PlanOutcome> {
  let result = await attempt(false);
  if (!result.ok && result.occupied) {
    if (!(await confirm(replaceMessage(library, date))))
      return { ok: false, cancelled: true, message: "Plan kept as it was" };
    result = await attempt(true);
  }
  return result.ok
    ? result
    : { ok: false, cancelled: false, message: result.message };
}

/** Plans a Workout on a date, asking before it replaces an existing plan. */
export function planOnDate(
  library: Library,
  date: string,
  source: PlanSource,
  confirm: Confirm,
): Promise<PlanOutcome> {
  return attemptWithReplace(library, date, confirm, (replace) =>
    source.kind === "starter"
      ? library.planStarterWorkout(date, source.id, { replace })
      : library.planWorkout(date, source.name, source.text, { replace }),
  );
}

/** Moves a plan to another date, asking before it replaces a plan there. */
export function movePlanTo(
  library: Library,
  from: string,
  to: string,
  confirm: Confirm,
): Promise<PlanOutcome> {
  return attemptWithReplace(library, to, confirm, (replace) =>
    library.movePlan(from, to, { replace }),
  );
}

/** Duration of a Planned Workout's text, or null when the text no longer parses. */
export function planDuration(plan: PlannedWorkout): number | null {
  const parsed = parseWorkout(plan.text);
  return parsed.ok ? planWorkout(parsed.workout, null).durationSeconds : null;
}

/** Plan ahead's rule, shared with the Calendar's current week: a day that has not passed, holds no plan and has no completed ride can be planned. */
export const canPlanDay = (
  day: { date: string; plan: unknown; rides?: readonly unknown[] },
  today: string,
) => !day.plan && !day.rides?.length && day.date >= today;
