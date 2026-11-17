import {
  type Library,
  type PlannedWorkout,
  parseWorkout,
  planWorkout,
} from "@turbo/core";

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

export function planDuration(
  plan: PlannedWorkout,
  thresholdHeartRate: number | null = null,
): number | null {
  const parsed = parseWorkout(plan.text, thresholdHeartRate);
  return parsed.ok ? planWorkout(parsed.workout, null).durationSeconds : null;
}

export const canPlanDay = (
  day: { date: string; plan: unknown; rides?: readonly unknown[] },
  today: string,
) => !day.plan && !day.rides?.length && day.date >= today;
