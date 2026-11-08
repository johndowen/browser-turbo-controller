// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  addCooldown,
  addRamp,
  addRepeat,
  addStep,
  addWarmup,
  type BlockPath,
  deleteBlock,
  duplicateBlock,
  formatWorkoutModel,
  groupStep,
  type ModelStep,
  type ModelStepInRepeat,
  moveBlock,
  type StepPatch,
  type Target,
  toggleRamp,
  ungroup,
  updateRepeat,
  updateStep,
  type WorkoutModel,
} from "@turbo/core";
import { otherUnit } from "./builderMode.js";

type AnyStep = ModelStep | ModelStepInRepeat;

function num(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function PowerField({
  label,
  value,
  unit,
  ftp,
  onChange,
}: {
  label: string;
  value: number;
  unit: "%" | "w";
  ftp: number | null;
  onChange: (v: number) => void;
}) {
  const other = otherUnit(value, unit, ftp);
  return (
    <span className="vb-field">
      <input
        type="number"
        min={0}
        step="any"
        aria-label={`${label} (${unit === "%" ? "% of FTP" : "watts"})`}
        value={value}
        onChange={(e) => onChange(num(e.target.value))}
        className="vb-num"
      />
      <span>{unit === "%" ? "%" : "W"}</span>
      {other ? <small className="wk-muted">= {other}</small> : null}
    </span>
  );
}

function StepBlock({
  step,
  at,
  ftp,
  name,
  apply,
  run,
}: {
  step: AnyStep;
  at: BlockPath;
  ftp: number | null;
  name: string;
  apply: (f: (m: WorkoutModel) => WorkoutModel) => void;
  run: boolean;
}) {
  const patch = (p: StepPatch) => apply((m) => updateStep(m, at, p));
  const minutes = Math.floor(step.durationSeconds / 60);
  const seconds = step.durationSeconds % 60;
  const target: Target = step.target;
  const setTarget = (t: Target) => patch({ target: t });
  return (
    <div className="vb-fields">
      {run && "label" in step ? (
        <input
          type="text"
          aria-label={`${name} name`}
          value={step.label}
          className="vb-name"
          onChange={(e) => patch({ label: e.target.value })}
        />
      ) : null}
      <span className="vb-field">
        <input
          type="number"
          min={0}
          aria-label={`${name} minutes`}
          className="vb-num"
          value={minutes}
          onChange={(e) =>
            patch({
              durationSeconds: Math.floor(num(e.target.value)) * 60 + seconds,
            })
          }
        />
        <span>m</span>
        <input
          type="number"
          min={0}
          max={59}
          aria-label={`${name} seconds`}
          className="vb-num"
          value={seconds}
          onChange={(e) =>
            patch({
              durationSeconds: minutes * 60 + Math.floor(num(e.target.value)),
            })
          }
        />
        <span>s</span>
      </span>
      {target.kind === "steady" ? (
        <PowerField
          label={`${name} power`}
          value={target.value}
          unit={target.unit}
          ftp={ftp}
          onChange={(value) => setTarget({ ...target, value })}
        />
      ) : (
        <>
          <PowerField
            label={`${name} ramp start`}
            value={target.from}
            unit={target.unit}
            ftp={ftp}
            onChange={(from) => setTarget({ ...target, from })}
          />
          <span aria-hidden="true">to</span>
          <PowerField
            label={`${name} ramp end`}
            value={target.to}
            unit={target.unit}
            ftp={ftp}
            onChange={(to) => setTarget({ ...target, to })}
          />
        </>
      )}
      <button
        type="button"
        className="btn btn--compact"
        aria-pressed={target.kind === "ramp"}
        onClick={() => apply((m) => toggleRamp(m, at))}
      >
        {target.kind === "ramp" ? "Make steady" : "Make Ramp"}
      </button>
    </div>
  );
}

function Actions({
  at,
  name,
  count,
  index,
  apply,
  extra,
}: {
  at: BlockPath;
  name: string;
  count: number;
  index: number;
  apply: (f: (m: WorkoutModel) => WorkoutModel) => void;
  extra?: React.ReactNode;
}) {
  return (
    <div
      className="vb-actions vb-actions--compact"
      role="group"
      aria-label={`${name} actions`}
    >
      <button
        type="button"
        className="btn btn--compact"
        aria-label={`Move ${name} up`}
        title="Move up"
        disabled={index === 0}
        onClick={() => apply((m) => moveBlock(m, at, -1))}
      >
        ↑
      </button>
      <button
        type="button"
        className="btn btn--compact"
        aria-label={`Move ${name} down`}
        title="Move down"
        disabled={index === count - 1}
        onClick={() => apply((m) => moveBlock(m, at, 1))}
      >
        ↓
      </button>
      <button
        type="button"
        className="btn btn--compact"
        aria-label={`Duplicate ${name}`}
        onClick={() => apply((m) => duplicateBlock(m, at))}
      >
        Duplicate
      </button>
      {extra}
      <button
        type="button"
        className="btn btn--compact btn-danger"
        aria-label={`Delete ${name}`}
        onClick={() => apply((m) => deleteBlock(m, at))}
      >
        Delete
      </button>
    </div>
  );
}

/** Visual mode: the Steps of a Workout as blocks. Every change is handed back as new notation. */
export function VisualBlocks({
  model,
  ftp,
  onTextChange,
  selected,
  onSelect,
}: {
  model: WorkoutModel;
  ftp: number | null;
  onTextChange: (text: string) => void;
  selected: BlockPath | null;
  onSelect: (at: BlockPath) => void;
}) {
  const isSelected = (at: BlockPath) =>
    selected !== null &&
    selected.item === at.item &&
    selected.inner === at.inner;
  const selectButton = (at: BlockPath, name: string) => (
    <button
      type="button"
      className="btn btn--compact"
      aria-pressed={isSelected(at)}
      aria-label={`Select ${name}`}
      onClick={() => onSelect(at)}
    >
      Select
    </button>
  );
  const apply = (f: (m: WorkoutModel) => WorkoutModel) =>
    onTextChange(formatWorkoutModel(f(model)));
  return (
    <div className="vb">
      <ol className="vb-list">
        {model.items.map((item, i) => {
          const at: BlockPath = { item: i };
          if (item.kind === "step") {
            const name = `Step ${i + 1}`;
            return (
              <li
                key={i}
                className={`vb-block vb-block--step${isSelected(at) ? " vb-block--selected" : ""}`}
              >
                {selectButton(at, name)}
                <StepBlock
                  step={item}
                  at={at}
                  ftp={ftp}
                  name={name}
                  apply={apply}
                  run
                />
                <Actions
                  at={at}
                  name={name}
                  count={model.items.length}
                  index={i}
                  apply={apply}
                  extra={
                    <button
                      type="button"
                      className="btn btn--compact"
                      aria-label={`Repeat ${name}`}
                      onClick={() => apply((m) => groupStep(m, i))}
                    >
                      Repeat
                    </button>
                  }
                />
              </li>
            );
          }
          const name = `Repeat ${i + 1}`;
          return (
            <li key={i} className="vb-block vb-block--repeat">
              <div className="vb-fields">
                <input
                  type="text"
                  aria-label={`${name} name`}
                  className="vb-name"
                  value={item.label}
                  onChange={(e) =>
                    apply((m) => updateRepeat(m, i, { label: e.target.value }))
                  }
                />
                <span className="vb-field">
                  <input
                    type="number"
                    min={1}
                    aria-label={`${name} count`}
                    className="vb-num"
                    value={item.count}
                    onChange={(e) =>
                      apply((m) =>
                        updateRepeat(m, i, { count: num(e.target.value) }),
                      )
                    }
                  />
                  <span>times</span>
                </span>
              </div>
              <ol className="vb-list">
                {item.steps.map((s, j) => {
                  const inner: BlockPath = { item: i, inner: j };
                  const sname = `${name} Step ${j + 1}`;
                  return (
                    <li
                      key={j}
                      className={`vb-block vb-block--step${isSelected(inner) ? " vb-block--selected" : ""}`}
                    >
                      {selectButton(inner, sname)}
                      <StepBlock
                        step={s}
                        at={inner}
                        ftp={ftp}
                        name={sname}
                        apply={apply}
                        run={false}
                      />
                      <Actions
                        at={inner}
                        name={sname}
                        count={item.steps.length}
                        index={j}
                        apply={apply}
                      />
                    </li>
                  );
                })}
              </ol>
              <div className="vb-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    apply((m) => {
                      const last = item.steps[item.steps.length - 1];
                      return last
                        ? duplicateBlock(m, {
                            item: i,
                            inner: item.steps.length - 1,
                          })
                        : m;
                    })
                  }
                >
                  Add Step to repeat
                </button>
              </div>
              <Actions
                at={at}
                name={name}
                count={model.items.length}
                index={i}
                apply={apply}
                extra={
                  <button
                    type="button"
                    className="btn"
                    onClick={() => apply((m) => ungroup(m, i))}
                  >
                    Ungroup
                  </button>
                }
              />
            </li>
          );
        })}
      </ol>
      <div className="vb-actions" role="group" aria-label="Add to Workout">
        <button type="button" className="btn" onClick={() => apply(addStep)}>
          Add Step
        </button>
        <button type="button" className="btn" onClick={() => apply(addRamp)}>
          Add Ramp
        </button>
        <button type="button" className="btn" onClick={() => apply(addRepeat)}>
          Add repeat
        </button>
        <button type="button" className="btn" onClick={() => apply(addWarmup)}>
          Add warm-up
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => apply(addCooldown)}
        >
          Add cool-down
        </button>
      </div>
    </div>
  );
}
