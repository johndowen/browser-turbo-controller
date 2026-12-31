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

export interface SeasonPlanForm {
  readonly holdFitness: string;
  readonly goal: {
    readonly kind: "" | "peak" | "raceSeason" | "base";
    readonly name: string;
    readonly date: string;
    readonly start: string;
    readonly end: string;
    readonly targetFitness: string;
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function optionalFitness(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n >= 1 && n <= 200 ? n : undefined;
}

function goalFromForm(
  g: SeasonPlanForm["goal"],
): SeasonGoal | null | undefined {
  if (g.kind === "") return null;
  const name = g.name.trim();
  if (name === "") return undefined;
  if (g.kind === "peak") {
    if (!DATE.test(g.date)) return undefined;
    const target = optionalFitness(g.targetFitness);
    if (target === undefined) return undefined;
    return target === null
      ? { kind: "peak", name, date: g.date }
      : { kind: "peak", name, date: g.date, targetFitness: target };
  }
  if (!DATE.test(g.start) || !DATE.test(g.end) || g.start > g.end) {
    return undefined;
  }
  return { kind: g.kind, name, start: g.start, end: g.end };
}

export function seasonPlanFromForm(form: SeasonPlanForm): SeasonPlan | null {
  const hold = optionalFitness(form.holdFitness);
  if (hold === undefined) return null;
  const goal = goalFromForm(form.goal);
  if (goal === undefined) return null;
  if (hold === null && !goal) return null;
  return { holdFitness: hold, goals: goal ? [goal] : [] };
}

export function seasonPlanFormFrom(plan: SeasonPlan): SeasonPlanForm {
  const g = plan.goals[0];
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    holdFitness: text(plan.holdFitness),
    goal: {
      kind: g ? g.kind : "",
      name: g ? g.name : "",
      date: g && g.kind === "peak" ? g.date : "",
      start: g && g.kind !== "peak" ? g.start : "",
      end: g && g.kind !== "peak" ? g.end : "",
      targetFitness: g && g.kind === "peak" ? text(g.targetFitness) : "",
    },
  };
}

export type SeasonGoalForm = SeasonPlanForm["goal"];

export type SeasonGoalMistakes = Partial<
  Record<"kind" | "name" | "date" | "start" | "end" | "targetFitness", string>
>;

export function seasonGoalMistakes(g: SeasonGoalForm): SeasonGoalMistakes {
  if (g.kind === "") return { kind: "Choose a kind." };
  const m: SeasonGoalMistakes = {};
  if (g.name.trim() === "") m.name = "Enter a name.";
  if (g.kind === "peak") {
    if (!DATE.test(g.date)) m.date = "Enter the date.";
    if (optionalFitness(g.targetFitness) === undefined) {
      m.targetFitness = "A Fitness from 1 to 200, or leave it empty.";
    }
    return m;
  }
  if (!DATE.test(g.start)) m.start = "Enter the start date.";
  if (!DATE.test(g.end)) m.end = "Enter the end date.";
  if (!m.start && !m.end && g.start > g.end) {
    m.end = "The end comes before the start.";
  }
  return m;
}

export function seasonPlanFromGoalForms(
  holdFitness: string,
  forms: readonly SeasonGoalForm[],
): SeasonPlan | null {
  const hold = optionalFitness(holdFitness);
  if (hold === undefined) return null;
  const goals: SeasonGoal[] = [];
  for (const f of forms) {
    const goal = goalFromForm(f);
    if (goal === undefined) return null;
    if (goal) goals.push(goal);
  }
  if (hold === null && goals.length === 0) return null;
  return { holdFitness: hold, goals };
}

export function seasonPlanGoalForms(plan: SeasonPlan): SeasonGoalForm[] {
  return plan.goals.map((g) => {
    const text = (n: number | null | undefined) => (n == null ? "" : String(n));
    return {
      kind: g.kind,
      name: g.name,
      date: g.kind === "peak" ? g.date : "",
      start: g.kind !== "peak" ? g.start : "",
      end: g.kind !== "peak" ? g.end : "",
      targetFitness: g.kind === "peak" ? text(g.targetFitness) : "",
    };
  });
}

export type SeasonAim = "event" | "season" | "base" | "fit";

export function seasonGoalFormsFor(
  aims: readonly SeasonAim[],
): SeasonGoalForm[] {
  const kinds = [
    ["event", "peak"],
    ["season", "raceSeason"],
    ["base", "base"],
  ] as const;
  return kinds
    .filter(([aim]) => aims.includes(aim))
    .map(([, kind]) => ({
      kind,
      name: "",
      date: "",
      start: "",
      end: "",
      targetFitness: "",
    }));
}

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const dayText = (iso: string): string => {
  const [, month, day] = iso.split("-");
  return `${Number(day)} ${monthNames[Number(month) - 1] ?? ""}`;
};

export function seasonPlanSummary(plan: SeasonPlan): string {
  const first = (g: SeasonGoal) => (g.kind === "peak" ? g.date : g.start);
  const parts = [...plan.goals]
    .sort((a, b) => first(a).localeCompare(first(b)))
    .map((g) =>
      g.kind === "peak"
        ? `${g.name} on ${dayText(g.date)}`
        : `${g.name} until ${dayText(g.end)}`,
    );
  const goals = parts.join(", then ");
  if (plan.holdFitness === null) return goals || "Just staying fit";
  const keep = `keeping Fitness near ${plan.holdFitness}`;
  return goals
    ? `${goals}, ${keep}`
    : `Keeping Fitness near ${plan.holdFitness}`;
}

const isDay = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

export function seasonPlanFrom(value: unknown): SeasonPlan | null {
  if (!isRecord(value)) return null;
  const v = value;
  const hold = v.holdFitness;
  if (hold !== null && !(typeof hold === "number" && Number.isFinite(hold)))
    return null;
  if (!Array.isArray(v.goals)) return null;
  const goals: SeasonGoal[] = [];
  for (const raw of v.goals) {
    if (!isRecord(raw)) return null;
    const g = raw;
    if (typeof g.name !== "string" || g.name === "") return null;
    if (g.kind === "peak") {
      if (!isDay(g.date)) return null;
      const t = g.targetFitness;
      if (t === undefined || t === null)
        goals.push({ kind: "peak", name: g.name, date: g.date });
      else if (typeof t === "number" && Number.isFinite(t))
        goals.push({
          kind: "peak",
          name: g.name,
          date: g.date,
          targetFitness: t,
        });
      else return null;
    } else if (g.kind === "raceSeason" || g.kind === "base") {
      if (!isDay(g.start) || !isDay(g.end)) return null;
      goals.push({ kind: g.kind, name: g.name, start: g.start, end: g.end });
    } else return null;
  }
  return { holdFitness: hold, goals };
}
