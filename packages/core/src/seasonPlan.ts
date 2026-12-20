export type SeasonGoal =
  | {
      readonly kind: "peak";
      readonly name: string;
      readonly date: string;
      readonly targetFitness?: number;
    }
  | {
      readonly kind: "raceSeason";
      readonly name: string;
      readonly start: string;
      readonly end: string;
    }
  | {
      readonly kind: "base";
      readonly name: string;
      readonly start: string;
      readonly end: string;
    };

export interface SeasonPlan {
  readonly holdFitness: number | null;
  readonly goals: readonly SeasonGoal[];
}

export type SeasonPhase = "base" | "build" | "peak" | "race season" | "hold";

export interface SeasonPhaseResult {
  readonly phase: SeasonPhase;
  readonly reason: string;
}

const parse = (k: string) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const daysBetween = (from: string, to: string) =>
  Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);

const RANK = { peak: 0, raceSeason: 1, base: 2 } as const;

export function phaseGoal(plan: SeasonPlan, today: string): SeasonGoal | null {
  return nearest(plan, today)?.goal ?? null;
}

function nearest(
  plan: SeasonPlan,
  today: string,
): { goal: SeasonGoal; distance: number } | undefined {
  let best: { goal: SeasonGoal; distance: number } | undefined;
  for (const goal of plan.goals) {
    let distance: number;
    if (goal.kind === "peak") {
      distance = daysBetween(today, goal.date);
      if (distance < 0) continue;
    } else {
      if (today < goal.start || today > goal.end) continue;
      distance = daysBetween(today, goal.end);
    }
    if (
      !best ||
      distance < best.distance ||
      (distance === best.distance && RANK[goal.kind] < RANK[best.goal.kind])
    ) {
      best = { goal, distance };
    }
  }
  return best;
}

export function seasonPhase(
  plan: SeasonPlan,
  today: string,
): SeasonPhaseResult {
  const best = nearest(plan, today);
  if (!best) {
    return {
      phase: "hold",
      reason:
        plan.holdFitness === null
          ? "Hold: no goal ahead"
          : `Hold: keeping Fitness near ${plan.holdFitness}`,
    };
  }
  const { goal, distance } = best;
  if (goal.kind === "raceSeason") {
    return { phase: "race season", reason: `Race season: ${goal.name}` };
  }
  if (goal.kind === "base") {
    return { phase: "base", reason: `Base: ${goal.name}` };
  }
  if (distance === 0) {
    return { phase: "peak", reason: `Peak: ${goal.name} today` };
  }
  const w = Math.ceil(distance / 7);
  const weeks = `${w} ${w === 1 ? "week" : "weeks"} to ${goal.name}`;
  if (distance <= 14) return { phase: "peak", reason: `Peak: ${weeks}` };
  if (distance <= 84) return { phase: "build", reason: `Build: ${weeks}` };
  return { phase: "base", reason: `Base: ${weeks}` };
}

export function holdFitnessPlan(
  text: string,
  current: SeasonPlan | null,
): SeasonPlan | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  if (n < 1 || n > 200) return null;
  return { holdFitness: n, goals: current?.goals ?? [] };
}
