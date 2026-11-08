import {
  type PatternParameter,
  type PatternSession,
  patternDefinition,
  patternEdited,
} from "@turbo/core";
import { askConfirm } from "./remoteNavigation.js";

const UNIT_SUFFIX: Record<PatternParameter["unit"], string> = {
  x: "",
  "%": "%",
  s: " s",
};

/**
 * Sliders for the numbers of the Pattern a Workout was generated from. They
 * regenerate live until the Rider edits by hand; after that Regenerate asks first.
 */
export function PatternPanel({
  session,
  text,
  onChange,
  onRegenerate,
}: {
  session: PatternSession;
  text: string;
  onChange: (key: string, value: number) => void;
  onRegenerate: () => void;
}) {
  const def = patternDefinition(session.id);
  const edited = patternEdited(session, text);
  return (
    <fieldset className="wk-pattern">
      <legend>{def.name} Pattern</legend>
      {def.parameters.map((p) => (
        <label key={p.key} className="wk-pattern__row">
          <span>{p.label}</span>
          <input
            type="range"
            min={p.min}
            max={p.max}
            step={p.step}
            value={session.values[p.key] ?? p.default}
            onChange={(e) => onChange(p.key, Number(e.currentTarget.value))}
          />
          <output>
            {session.values[p.key] ?? p.default}
            {UNIT_SUFFIX[p.unit]}
          </output>
        </label>
      ))}
      {edited ? (
        <p>
          <small className="wk-muted">
            You have edited this Workout, so the sliders no longer change it.
          </small>{" "}
          <button
            type="button"
            className="btn"
            onClick={() =>
              void askConfirm("Replace your edits with the Pattern?").then(
                (ok) => ok && onRegenerate(),
              )
            }
          >
            Regenerate
          </button>
        </p>
      ) : null}
    </fieldset>
  );
}
