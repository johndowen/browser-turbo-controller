// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
import {
  type HeartRateTarget,
  heartRateTargetText,
  parseWorkout,
  type Target,
} from "./workout.js";
import type {
  ModelItem,
  ModelRepeat,
  ModelStep,
  ModelStepInRepeat,
  WorkoutModel,
} from "./workoutModel.js";

export interface BlockPath {
  readonly item: number;
  readonly inner?: number;
}

export type StepPatch = Partial<{
  label: string;
  durationSeconds: number;
  target: Target;
  heartRate: HeartRateTarget | null;
}>;

const DEFAULT_STEP: Target = { kind: "steady", value: 60, unit: "%" };

function trailingLabel(model: WorkoutModel): string {
  return model.items[model.items.length - 1]?.label ?? "";
}

function append(model: WorkoutModel, item: ModelItem): WorkoutModel {
  return { ...model, items: [...model.items, item] };
}

export function addStep(model: WorkoutModel): WorkoutModel {
  return append(model, {
    kind: "step",
    label: trailingLabel(model),
    durationSeconds: 300,
    target: DEFAULT_STEP,
  });
}

export function addRamp(model: WorkoutModel): WorkoutModel {
  const target: Target = { kind: "ramp", from: 60, to: 80, unit: "%" };
  return append(model, {
    kind: "step",
    label: trailingLabel(model),
    durationSeconds: 300,
    target,
  });
}

export function addRepeat(model: WorkoutModel): WorkoutModel {
  const steps: ModelStepInRepeat[] = [
    {
      kind: "step",
      durationSeconds: 60,
      target: { kind: "steady", value: 110, unit: "%" },
    },
    {
      kind: "step",
      durationSeconds: 60,
      target: { kind: "steady", value: 55, unit: "%" },
    },
  ];
  return append(model, {
    kind: "repeat",
    label: trailingLabel(model),
    count: 5,
    steps,
  });
}

export function addWarmup(model: WorkoutModel): WorkoutModel {
  const target: Target = { kind: "ramp", from: 40, to: 70, unit: "%" };
  return append(model, {
    kind: "step",
    label: "Warmup",
    durationSeconds: 600,
    target,
  });
}

export function addCooldown(model: WorkoutModel): WorkoutModel {
  const target: Target = { kind: "ramp", from: 70, to: 40, unit: "%" };
  return append(model, {
    kind: "step",
    label: "Cooldown",
    durationSeconds: 300,
    target,
  });
}

function mapItems(
  model: WorkoutModel,
  f: (items: ModelItem[]) => void,
): WorkoutModel {
  const items = [...model.items];
  f(items);
  return { ...model, items };
}

function patchedFields(step: ModelStep | ModelStepInRepeat, patch: StepPatch) {
  const heartRate =
    patch.heartRate === undefined ? step.heartRate : patch.heartRate;
  return {
    durationSeconds: patch.durationSeconds ?? step.durationSeconds,
    target: patch.target ?? step.target,
    ...(heartRate ? { heartRate } : {}),
    ...(step.coach ? { coach: step.coach } : {}),
  };
}

function patchStep(step: ModelStep, patch: StepPatch): ModelStep {
  return {
    kind: "step",
    label: patch.label ?? step.label,
    ...patchedFields(step, patch),
  };
}

function patchInnerStep(
  step: ModelStepInRepeat,
  patch: StepPatch,
): ModelStepInRepeat {
  return { kind: "step", ...patchedFields(step, patch) };
}

export function updateStep(
  model: WorkoutModel,
  at: BlockPath,
  patch: StepPatch,
): WorkoutModel {
  return mapItems(model, (items) => {
    const item = items[at.item];
    if (!item) return;
    if (item.kind === "step" && at.inner === undefined)
      items[at.item] = patchStep(item, patch);
    else if (item.kind === "repeat" && at.inner !== undefined) {
      const steps = [...item.steps];
      const inner = steps[at.inner];
      if (inner) steps[at.inner] = patchInnerStep(inner, patch);
      items[at.item] = { ...item, steps };
    }
  });
}

const MIN_HEART_RATE_SECONDS = 600;

function stepAt(model: WorkoutModel, at: BlockPath) {
  const item = model.items[at.item];
  if (at.inner === undefined) return item?.kind === "step" ? item : null;
  return item?.kind === "repeat" ? (item.steps[at.inner] ?? null) : null;
}

export function setHeartRateTarget(
  model: WorkoutModel,
  at: BlockPath,
  heartRate: HeartRateTarget,
): WorkoutModel {
  const step = stepAt(model, at);
  if (!step) return model;
  const durationSeconds = Math.max(
    step.durationSeconds,
    MIN_HEART_RATE_SECONDS,
  );
  const parsed = parseWorkout(
    `-${durationSeconds}s ${heartRateTargetText(heartRate)}`,
  );
  if (!parsed.ok) return model;
  const only = parsed.workout.steps[0];
  if (!only?.heartRate) return model;
  return updateStep(model, at, {
    durationSeconds,
    target: only.target,
    heartRate: only.heartRate,
  });
}

export function setPowerTarget(
  model: WorkoutModel,
  at: BlockPath,
): WorkoutModel {
  if (!stepAt(model, at)?.heartRate) return model;
  return updateStep(model, at, { heartRate: null });
}

export function updateRepeat(
  model: WorkoutModel,
  index: number,
  patch: Partial<Pick<ModelRepeat, "label" | "count">>,
): WorkoutModel {
  return mapItems(model, (items) => {
    const item = items[index];
    if (item?.kind === "repeat")
      items[index] = {
        ...item,
        ...patch,
        count: Math.max(1, Math.floor(patch.count ?? item.count)),
      };
  });
}

export function toggleRamp(model: WorkoutModel, at: BlockPath): WorkoutModel {
  const item = stepAt(model, at);
  if (!item || item.heartRate) return model;
  const t = item.target;
  if (t.kind === "ramp")
    return updateStep(model, at, {
      target: { kind: "steady", value: t.from, unit: t.unit },
    });
  const rounding = t.unit === "w" ? 5 : 1;
  const to = Math.round((t.value * 1.25) / rounding) * rounding;
  return updateStep(model, at, {
    target: { kind: "ramp", from: t.value, to, unit: t.unit },
  });
}

export function groupStep(model: WorkoutModel, index: number): WorkoutModel {
  return mapItems(model, (items) => {
    const item = items[index];
    if (item?.kind !== "step") return;
    const { label, ...step } = item;
    items[index] = { kind: "repeat", label, count: 2, steps: [step] };
  });
}

export function ungroup(model: WorkoutModel, index: number): WorkoutModel {
  return mapItems(model, (items) => {
    const item = items[index];
    if (item?.kind !== "repeat") return;
    items.splice(
      index,
      1,
      ...item.steps.map((s): ModelStep => ({ ...s, label: item.label })),
    );
  });
}

function editList(
  model: WorkoutModel,
  at: BlockPath,
  f: (arr: unknown[], i: number) => void,
): WorkoutModel {
  const { inner } = at;
  if (inner === undefined) return mapItems(model, (items) => f(items, at.item));
  return mapItems(model, (items) => {
    const item = items[at.item];
    if (item?.kind !== "repeat") return;
    const steps = [...item.steps];
    f(steps, inner);
    items[at.item] = { ...item, steps };
  });
}

export function moveBlock(
  model: WorkoutModel,
  at: BlockPath,
  direction: -1 | 1,
): WorkoutModel {
  return editList(model, at, (arr, i) => {
    const j = i + direction;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  });
}

export function duplicateBlock(
  model: WorkoutModel,
  at: BlockPath,
): WorkoutModel {
  return editList(model, at, (arr, i) => {
    if (i < arr.length) arr.splice(i + 1, 0, arr[i]);
  });
}

export function deleteBlock(model: WorkoutModel, at: BlockPath): WorkoutModel {
  const next = editList(model, at, (arr, i) => {
    arr.splice(i, 1);
  });
  return {
    items: next.items.filter((i) => i.kind !== "repeat" || i.steps.length > 0),
  };
}
