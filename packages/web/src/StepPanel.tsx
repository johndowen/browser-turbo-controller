// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
import {
  adjustStep,
  type BlockPath,
  formatWorkoutModel,
  passesAffected,
  setStepZone,
  stepAt,
  type WorkoutModel,
} from "@turbo/core";
import { formatDuration } from "./format.js";
import { targetText } from "./WorkoutGraph.js";

const ZONE_BUTTONS = [0, 1, 2, 3, 4, 5];

/**
 * The selected Step's panel: the same changes as dragging the preview graph,
 * as buttons, so the keyboard and a Remote can do everything a pointer can.
 */
export function StepPanel({
  model,
  at,
  ftp,
  onTextChange,
}: {
  model: WorkoutModel;
  at: BlockPath;
  ftp: number | null;
  onTextChange: (text: string) => void;
}) {
  const step = stepAt(model, at);
  if (!step) return null;
  const passes = passesAffected(model, at);
  const change = (by: { seconds?: number; percent?: number }) =>
    onTextChange(formatWorkoutModel(adjustStep(model, at, by, ftp)));
  return (
    <section className="vb-panel" aria-label="Selected Step">
      <b>
        {formatDuration(step.durationSeconds)} at {targetText(step.target)}
      </b>
      {passes > 1 ? (
        <p role="note" className="wk-box wk-box--ok">
          This Step is in a repeat: changing it changes all {passes} passes.
        </p>
      ) : null}
      <div className="vb-panel__row" role="group" aria-label="Time">
        <button
          type="button"
          className="btn"
          onClick={() => change({ seconds: -30 })}
        >
          −30 s
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => change({ seconds: 30 })}
        >
          +30 s
        </button>
      </div>
      <div className="vb-panel__row" role="group" aria-label="Power">
        <button
          type="button"
          className="btn"
          onClick={() => change({ percent: -1 })}
        >
          −1%
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => change({ percent: 1 })}
        >
          +1%
        </button>
        {ZONE_BUTTONS.map((z) => (
          <button
            key={z}
            type="button"
            className="btn"
            aria-label={`Zone ${z + 1}`}
            onClick={() =>
              onTextChange(formatWorkoutModel(setStepZone(model, at, z, ftp)))
            }
          >
            Z{z + 1}
          </button>
        ))}
      </div>
    </section>
  );
}
