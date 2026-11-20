// biome-ignore-all lint/style/useTemplate: existing string concatenation; separate cleanup
// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup

import {
  type HeartRateTarget,
  heartRateTargetText,
  parseWorkout,
  type Target,
  type WorkoutError,
} from "./workout.js";
import {
  COACH_LINE_MARK,
  formatCoachLines,
  parseCoachLine,
  type StepCoach,
  type TalkLevel,
} from "./workoutCoach.js";

export interface ModelStep {
  readonly kind: "step";
  readonly label: string;
  readonly durationSeconds: number;
  readonly target: Target;
  readonly heartRate?: HeartRateTarget;
  readonly coach?: StepCoach;
}

export interface ModelRepeat {
  readonly kind: "repeat";
  readonly label: string;
  readonly count: number;
  readonly steps: readonly ModelStepInRepeat[];
}

export type ModelStepInRepeat = Omit<ModelStep, "label"> & {
  readonly label?: never;
};

export type ModelItem = ModelStep | ModelRepeat;

export interface WorkoutModel {
  readonly items: readonly ModelItem[];
  readonly talk?: TalkLevel;
}

export type ModelParseResult =
  | { readonly ok: true; readonly model: WorkoutModel }
  | { readonly ok: false; readonly errors: readonly WorkoutError[] };

interface OpenGroup {
  readonly line: number;
  readonly label: string;
  readonly count: number;
  readonly steps: ModelStepInRepeat[];
}

export function parseWorkoutModel(
  text: string,
  thresholdHeartRate: number | null = null,
): ModelParseResult {
  const items: ModelItem[] = [];
  const errors: WorkoutError[] = [];
  let label = "";
  let group: OpenGroup | null = null;
  let talk: TalkLevel | undefined;
  let last: {
    lines: string[];
    replace: (coach: StepCoach | undefined) => void;
  } | null = null;

  const closeGroup = () => {
    if (!group) return;
    if (group.steps.length === 0) {
      errors.push({
        line: group.line,
        message: `Repeat ${group.count}x has no Steps below it`,
      });
    } else {
      items.push({
        kind: "repeat",
        label: group.label,
        count: group.count,
        steps: group.steps,
      });
    }
    group = null;
  };

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const trimmed = raw.trim();
    if (trimmed === "") {
      closeGroup();
      last = null;
      return;
    }

    if (trimmed.startsWith(COACH_LINE_MARK)) {
      if (!last) {
        const coachLine = parseCoachLine(trimmed);
        if (typeof coachLine === "string")
          errors.push({ line, message: coachLine });
        else if (coachLine.kind === "talk" && items.length === 0 && !group)
          talk = coachLine.talk;
        else
          errors.push({
            line,
            message: "A Coach line belongs directly under a Step",
          });
        return;
      }
      const lines = [...last.lines, trimmed];
      const reparsed = parseWorkout(lines.join("\n"), thresholdHeartRate);
      if (!reparsed.ok) {
        const mine = reparsed.errors.find((e) => e.line === lines.length);
        errors.push({
          line,
          message: mine?.message ?? "This Coach line cannot be read",
        });
        return;
      }
      last.lines = lines;
      last.replace(reparsed.workout.steps[0]?.coach);
      return;
    }

    last = null;
    if (!trimmed.startsWith("-")) {
      const repeat = /(^|\s)(\d+)x(?=\s|$)/i.exec(trimmed);
      if (repeat && group && group.steps.length === 0) {
        errors.push({
          line,
          message: "Repeats cannot be nested: this repeat sits inside another",
        });
        group = null;
        return;
      }
      closeGroup();
      if (!repeat) {
        label = trimmed;
        return;
      }
      const count = Number(repeat[2]);
      const rest = trimmed.replace(repeat[0], " ").trim();
      if (rest) label = rest;
      if (count < 1) {
        errors.push({ line, message: "A repeat count must be at least 1" });
        return;
      }
      group = { line, label, count, steps: [] };
      return;
    }

    const parsed = parseWorkout(trimmed, thresholdHeartRate);
    if (!parsed.ok) {
      for (const e of parsed.errors) errors.push({ line, message: e.message });
      return;
    }
    const only = parsed.workout.steps[0]!;
    const step: ModelStepInRepeat = {
      kind: "step",
      durationSeconds: only.durationSeconds,
      target: only.target,
      ...(only.heartRate ? { heartRate: only.heartRate } : {}),
    };
    const lines = [trimmed];
    let target: { coach?: StepCoach | undefined } = step;
    if (group) group.steps.push(step);
    else {
      const item = { ...step, label };
      items.push(item);
      target = item;
    }
    last = {
      lines,
      replace: (coach) => {
        if (coach) target.coach = coach;
      },
    };
  });
  closeGroup();

  if (items.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "The Workout has no Steps" });
  }
  if (errors.length > 0)
    return { ok: false, errors: [...errors].sort((a, b) => a.line - b.line) };
  return { ok: true, model: talk ? { items, talk } : { items } };
}

function formatDuration(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${s ? `${s}s` : ""}`;
}

function formatTarget(step: ModelStepInRepeat | ModelStep): string {
  const { target } = step;
  if (step.heartRate) return heartRateTargetText(step.heartRate);
  if (target.kind === "ramp")
    return `ramp ${target.from}-${target.to}${target.unit}`;
  return `${target.value}${target.unit}`;
}

function formatStep(step: ModelStepInRepeat | ModelStep): string[] {
  return [
    `-${formatDuration(step.durationSeconds)} ${formatTarget(step)}`,
    ...formatCoachLines(step.coach),
  ];
}

export function formatWorkoutModel(model: WorkoutModel): string {
  const lines: string[] = [];
  let label = "";
  let openBlock = false;
  lines.push(...formatCoachLines(undefined, model.talk ?? null));
  const section = () => {
    if (lines.length > 0) lines.push("");
    openBlock = false;
  };

  for (const item of model.items) {
    if (item.kind === "repeat") {
      section();
      lines.push(
        item.label ? `${item.label} ${item.count}x` : `${item.count}x`,
      );
      label = item.label;
      for (const step of item.steps) lines.push(...formatStep(step));
      openBlock = true;
      continue;
    }
    if (item.label !== label) {
      section();
      lines.push(item.label);
      label = item.label;
    } else if (openBlock) {
      section();
    }
    lines.push(...formatStep(item));
  }
  return lines.join("\n") + "\n";
}
