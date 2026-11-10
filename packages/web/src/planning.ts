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

/** Plans a Workout on a date, asking before it replaces an existing plan. */
export async function planOnDate(
  library: Library,
  date: string,
  source: PlanSource,
  confirm: Confirm,
): Promise<PlanOutcome> {
  const run = (replace: boolean) =>
    source.kind === "starter"
      ? library.planStarterWorkout(date, source.id, { replace })
      : library.planWorkout(date, source.name, source.text, { replace });
  let result = await run(false);
  if (!result.ok && result.occupied) {
    if (!(await confirm(replaceMessage(library, date))))
      return { ok: false, cancelled: true, message: "Plan kept as it was" };
    result = await run(true);
  }
  return result.ok
    ? result
    : { ok: false, cancelled: false, message: result.message };
}

/** Moves a plan to another date, asking before it replaces a plan there. */
export async function movePlanTo(
  library: Library,
  from: string,
  to: string,
  confirm: Confirm,
): Promise<PlanOutcome> {
  let result = await library.movePlan(from, to);
  if (!result.ok && result.occupied) {
    if (!(await confirm(replaceMessage(library, to))))
      return { ok: false, cancelled: true, message: "Plan kept as it was" };
    result = await library.movePlan(from, to, { replace: true });
  }
  return result.ok
    ? result
    : { ok: false, cancelled: false, message: result.message };
}

/** Duration of a Planned Workout's text, or null when the text no longer parses. */
export function planDuration(plan: PlannedWorkout): number | null {
  const parsed = parseWorkout(plan.text);
  return parsed.ok ? planWorkout(parsed.workout, null).durationSeconds : null;
}
