import { stepAt } from "./stepAdjust.js";
import type { StepCoach, TalkLevel, WrittenCue } from "./workoutCoach.js";
import type { WorkoutModel } from "./workoutModel.js";
import type { BlockPath } from "./workoutModelEdit.js";

export const NEW_CUE: WrittenCue = {
  when: { kind: "start" },
  say: { kind: "words", text: "Go!" },
};

function setCoach(
  model: WorkoutModel,
  at: BlockPath,
  change: (coach: StepCoach) => StepCoach,
): WorkoutModel {
  const step = stepAt(model, at);
  if (!step) return model;
  const next = change(step.coach ?? { cues: [], talk: null });
  return replaceCoach(model, at, next);
}

function replaceCoach(
  model: WorkoutModel,
  at: BlockPath,
  coach: StepCoach,
): WorkoutModel {
  const items = [...model.items];
  const item = items[at.item];
  if (!item) return model;
  const value = coach.cues.length === 0 && coach.talk === null ? null : coach;
  if (item.kind === "step" && at.inner === undefined) {
    const { coach: _old, ...rest } = item;
    items[at.item] = value ? { ...rest, coach: value } : rest;
  } else if (item.kind === "repeat" && at.inner !== undefined) {
    const steps = [...item.steps];
    const inner = steps[at.inner];
    if (inner) {
      const { coach: _old, ...rest } = inner;
      steps[at.inner] = value ? { ...rest, coach: value } : rest;
    }
    items[at.item] = { ...item, steps };
  }
  return { ...model, items };
}

export function addCue(
  model: WorkoutModel,
  at: BlockPath,
  cue: WrittenCue = NEW_CUE,
): WorkoutModel {
  return setCoach(model, at, (c) => ({ ...c, cues: [...c.cues, cue] }));
}

export function changeCue(
  model: WorkoutModel,
  at: BlockPath,
  index: number,
  cue: WrittenCue,
): WorkoutModel {
  return setCoach(model, at, (c) => ({
    ...c,
    cues: c.cues.map((old, i) => (i === index ? cue : old)),
  }));
}

export function removeCue(
  model: WorkoutModel,
  at: BlockPath,
  index: number,
): WorkoutModel {
  return setCoach(model, at, (c) => ({
    ...c,
    cues: c.cues.filter((_, i) => i !== index),
  }));
}

export function setStepTalk(
  model: WorkoutModel,
  at: BlockPath,
  talk: TalkLevel | null,
): WorkoutModel {
  return setCoach(model, at, (c) => ({ ...c, talk }));
}

export function setWorkoutTalk(
  model: WorkoutModel,
  talk: TalkLevel | null,
): WorkoutModel {
  const { talk: _drop, ...rest } = model;
  return talk ? { ...rest, talk } : rest;
}
