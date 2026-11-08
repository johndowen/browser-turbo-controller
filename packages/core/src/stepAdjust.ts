// biome-ignore-all lint/suspicious/useIterableCallbackReturn: callback return value intentionally unused; separate cleanup
/**
 * Adjusting one Step by amounts, for the preview graph's drag handles and the
 * Step panel's buttons. Both use the same functions, so every drag has a button
 * equivalent. Pure and DOM-free; the result is a new Workout model.
 */
import type { Target } from "./workout.js";
import type {
  ModelRepeat,
  ModelStep,
  ModelStepInRepeat,
  WorkoutModel,
} from "./workoutModel.js";
import type { BlockPath } from "./workoutModelEdit.js";
import { updateStep } from "./workoutModelEdit.js";

export const MIN_STEP_SECONDS = 10;
export const MAX_STEP_SECONDS = 4 * 3600;
export const MIN_POWER_PERCENT = 10;
export const MAX_POWER_PERCENT = 300;
/** Percent of FTP at the middle of each Zone from Z1 to Z6, used by the Zone shortcuts. */
export const ZONE_SHORTCUT_PERCENT: readonly number[] = [
  50, 65, 83, 98, 113, 135,
];
/** Stands in for FTP when watts Steps are adjusted before an FTP is set. */
const REFERENCE_FTP = 250;

/** The place of every Step in playing order, repeat passes unrolled to the one group Step they come from. */
export function stepPaths(model: WorkoutModel): BlockPath[] {
  const paths: BlockPath[] = [];
  model.items.forEach((item, i) => {
    if (item.kind === "step") paths.push({ item: i });
    else
      for (let pass = 0; pass < item.count; pass++)
        item.steps.forEach((_, j) => paths.push({ item: i, inner: j }));
  });
  return paths;
}

export function stepAt(
  model: WorkoutModel,
  at: BlockPath,
): ModelStep | ModelStepInRepeat | null {
  const item = model.items[at.item];
  if (!item) return null;
  if (at.inner === undefined) return item.kind === "step" ? item : null;
  return item.kind === "repeat" ? (item.steps[at.inner] ?? null) : null;
}

/** How many passes editing this Step changes: the repeat's count, or 1 outside a repeat. */
export function passesAffected(model: WorkoutModel, at: BlockPath): number {
  const item = model.items[at.item];
  return at.inner !== undefined && item?.kind === "repeat"
    ? (item as ModelRepeat).count
    : 1;
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

function ends(target: Target): [number, number] {
  return target.kind === "ramp"
    ? [target.from, target.to]
    : [target.value, target.value];
}

function limits(unit: Target["unit"], ftp: number | null): [number, number] {
  if (unit === "%") return [MIN_POWER_PERCENT, MAX_POWER_PERCENT];
  const ref = ftp ?? REFERENCE_FTP;
  return [
    Math.round((MIN_POWER_PERCENT * ref) / 100),
    Math.round((MAX_POWER_PERCENT * ref) / 100),
  ];
}

function tidy(unit: Target["unit"], v: number): number {
  return unit === "w" ? Math.round(v) : Math.round(v * 10) / 10;
}

/** Moves the whole target (both ends of a Ramp) by an amount in its own unit, held within limits. */
function shiftTarget(
  target: Target,
  delta: number,
  ftp: number | null,
): Target {
  const [a, b] = ends(target);
  const [lo, hi] = limits(target.unit, ftp);
  const d = clamp(delta, lo - Math.min(a, b), hi - Math.max(a, b));
  const move = (v: number) => tidy(target.unit, v + d);
  return target.kind === "ramp"
    ? { ...target, from: move(a), to: move(b) }
    : { ...target, value: move(a) };
}

/** The amount of the Step's own unit that one percent of FTP is worth. */
function perPercent(unit: Target["unit"], ftp: number | null): number {
  return unit === "%" ? 1 : (ftp ?? REFERENCE_FTP) / 100;
}

/**
 * Changes a Step's time and power by amounts: seconds, and percent of FTP
 * (watts Steps move by the same share of FTP). Time and power stay within limits.
 */
export function adjustStep(
  model: WorkoutModel,
  at: BlockPath,
  by: { seconds?: number; percent?: number },
  ftp: number | null,
): WorkoutModel {
  const step = stepAt(model, at);
  if (!step) return model;
  const durationSeconds = clamp(
    Math.round(step.durationSeconds + (by.seconds ?? 0)),
    MIN_STEP_SECONDS,
    MAX_STEP_SECONDS,
  );
  const target = by.percent
    ? shiftTarget(
        step.target,
        by.percent * perPercent(step.target.unit, ftp),
        ftp,
      )
    : step.target;
  return updateStep(model, at, { durationSeconds, target });
}

/** Zone shortcut: moves the Step (a Ramp keeps its shape) so its average sits in the middle of the Zone, Z1 to Z6. */
export function setStepZone(
  model: WorkoutModel,
  at: BlockPath,
  zone: number,
  ftp: number | null,
): WorkoutModel {
  const step = stepAt(model, at);
  const mid = ZONE_SHORTCUT_PERCENT[zone];
  if (!step || mid === undefined) return model;
  const [a, b] = ends(step.target);
  const per = perPercent(step.target.unit, ftp);
  return adjustStep(
    model,
    at,
    { percent: (mid * per - (a + b) / 2) / per },
    ftp,
  );
}
