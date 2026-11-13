import {
  generatePattern,
  type PatternId,
  resolvePatternValues,
} from "./patterns.js";
import { formatWorkoutModel } from "./workoutModel.js";

export interface PatternSession {
  readonly id: PatternId;
  readonly values: Readonly<Record<string, number>>;
  readonly generated: string;
}

export type PatternChange =
  | {
      readonly kind: "regenerated";
      readonly session: PatternSession;
      readonly text: string;
    }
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

export function regeneratePattern(session: PatternSession): {
  session: PatternSession;
  text: string;
} {
  return generate(session.id, session.values);
}
