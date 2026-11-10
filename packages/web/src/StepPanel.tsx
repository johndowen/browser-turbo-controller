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
import { Button } from "./components.js";
import { formatDuration } from "./format.js";
import { targetText } from "./WorkoutGraph.js";

const ZONE_BUTTONS = [0, 1, 2, 3, 4, 5];

/**
 * The selected Step's panel: the same changes as dragging the preview graph,
 * as buttons, so the keyboard can do everything a pointer can.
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
        <Button onClick={() => change({ seconds: -30 })}>−30 s</Button>
        <Button onClick={() => change({ seconds: 30 })}>+30 s</Button>
      </div>
      <div className="vb-panel__row" role="group" aria-label="Power">
        <Button onClick={() => change({ percent: -1 })}>−1%</Button>
        <Button onClick={() => change({ percent: 1 })}>+1%</Button>
        {ZONE_BUTTONS.map((z) => (
          <Button
            key={z}
            aria-label={`Zone ${z + 1}`}
            onClick={() =>
              onTextChange(formatWorkoutModel(setStepZone(model, at, z, ftp)))
            }
          >
            Z{z + 1}
          </Button>
        ))}
      </div>
    </section>
  );
}
