// biome-ignore-all lint/style/useTemplate: existing string concatenation; separate cleanup
// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * The Workout model: the structure of the Workout notation (see workout.ts) as
 * data, so a builder can edit it and write it back as text. Pure and DOM-free.
 *
 * Unlike a parsed Workout, repeat blocks are kept as groups rather than unrolled.
 * Labels are the effective labels: a Step with no label line of its own carries
 * the last label above it, exactly as the notation reads.
 */
import { parseWorkout, type Target, type WorkoutError } from "./workout.js";

export interface ModelStep {
  readonly kind: "step";
  readonly label: string;
  readonly durationSeconds: number;
  readonly target: Target;
}

/** A repeat group. Its Steps carry the group's label; a group of one pass is allowed. */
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

export function parseWorkoutModel(text: string): ModelParseResult {
  const items: ModelItem[] = [];
  const errors: WorkoutError[] = [];
  let label = "";
  let group: OpenGroup | null = null;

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
      return;
    }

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

    // Reuse the Workout parser for the Step itself; it reports line 1 for this one line.
    const parsed = parseWorkout(trimmed);
    if (!parsed.ok) {
      for (const e of parsed.errors) errors.push({ line, message: e.message });
      return;
    }
    const only = parsed.workout.steps[0]!;
    const step = {
      kind: "step" as const,
      durationSeconds: only.durationSeconds,
      target: only.target,
    };
    if (group) group.steps.push(step);
    else items.push({ ...step, label });
  });
  closeGroup();

  if (items.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "The Workout has no Steps" });
  }
  if (errors.length > 0)
    return { ok: false, errors: [...errors].sort((a, b) => a.line - b.line) };
  return { ok: true, model: { items } };
}

function formatDuration(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${s ? `${s}s` : ""}`;
}

function formatStep(step: ModelStepInRepeat | ModelStep): string {
  const { target } = step;
  const body =
    target.kind === "ramp"
      ? `ramp ${target.from}-${target.to}${target.unit}`
      : `${target.value}${target.unit}`;
  return `-${formatDuration(step.durationSeconds)} ${body}`;
}

/**
 * Writes a model in the standard tidy layout: a label line when the label
 * changes, `Label Nx` before a repeat group, one `-<duration> <target>` line per
 * Step, and a blank line between sections.
 */
export function formatWorkoutModel(model: WorkoutModel): string {
  const lines: string[] = [];
  let label = "";
  let openBlock = false;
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
      for (const step of item.steps) lines.push(formatStep(step));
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
    lines.push(formatStep(item));
  }
  return lines.join("\n") + "\n";
}
