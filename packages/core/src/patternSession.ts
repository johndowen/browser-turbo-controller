/**
 * A Pattern session: the Pattern a new Workout was generated from, the numbers
 * chosen for it and the text it last generated. While the Workout's text still
 * equals the generated text, changing a number regenerates it live; after a
 * hand edit the Rider must confirm before the edits are replaced. Pure and DOM-free.
 */
import {
  generatePattern,
  type PatternId,
  resolvePatternValues,
} from "./patterns.js";
import { formatWorkoutModel } from "./workoutModel.js";

export interface PatternSession {
  readonly id: PatternId;
  readonly values: Readonly<Record<string, number>>;
  /** The text the Pattern last generated with `values`. */
  readonly generated: string;
}

export type PatternChange =
  | {
      readonly kind: "regenerated";
      readonly session: PatternSession;
      readonly text: string;
    }
  /** `session` holds the new numbers; the Rider chooses Regenerate to apply them. */
  | { readonly kind: "needs-confirmation"; readonly session: PatternSession };

const generate = (id: PatternId, values: Readonly<Record<string, number>>) => {
  const resolved = resolvePatternValues(id, values);
  const text = formatWorkoutModel(generatePattern(id, resolved));
  return { session: { id, values: resolved, generated: text }, text };
};

export function startPattern(id: PatternId): {
  session: PatternSession;
  text: string;
} {
  return generate(id, {});
}

/** True when the Workout's text no longer matches what the Pattern generated. */
export const patternEdited = (session: PatternSession, text: string): boolean =>
  text !== session.generated;

export function changePatternValues(
  session: PatternSession,
  text: string,
  changed: Readonly<Record<string, number>>,
): PatternChange {
  const values = resolvePatternValues(session.id, {
    ...session.values,
    ...changed,
  });
  if (patternEdited(session, text)) {
    return { kind: "needs-confirmation", session: { ...session, values } };
  }
  return { kind: "regenerated", ...generate(session.id, values) };
}

/** Replace the text with what the Pattern generates from the session's current numbers. */
export function regeneratePattern(session: PatternSession): {
  session: PatternSession;
  text: string;
} {
  return generate(session.id, session.values);
}
