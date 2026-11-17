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
  type HeartRateTarget,
  type ModelStep,
  type ModelStepInRepeat,
  moveBlock,
  type StepPatch,
  setHeartRateTarget,
  setPowerTarget,
  type Target,
  toggleRamp,
  ungroup,
  updateRepeat,
  updateStep,
  type WorkoutModel,
} from "@turbo/core";
import { otherUnit } from "./builderMode.js";
import { Button, Chip } from "./components.js";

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

const DEFAULT_HEART_RATE: Record<HeartRateTarget["kind"], HeartRateTarget> = {
  zone: { kind: "zone", from: 2, to: 2, targetBpm: null },
  lthr: { kind: "lthr", from: 82, to: 87, targetBpm: null },
  bpm: { kind: "bpm", from: 140, to: 140, targetBpm: 140 },
};

const HEART_RATE_KINDS = ["zone", "lthr", "bpm"] as const;

const HEART_RATE_KIND_LABEL: Record<HeartRateTarget["kind"], string> = {
  zone: "Heart-rate Zone",
  lthr: "% range",
  bpm: "bpm",
};

function HeartRateFields({
  name,
  heartRate,
  onChange,
}: {
  name: string;
  heartRate: HeartRateTarget;
  onChange: (h: HeartRateTarget) => void;
}) {
  const range = (from: number, to: number): HeartRateTarget => ({
    ...heartRate,
    from,
    to: Math.max(from, to),
  });
  const unit = heartRate.kind === "lthr" ? "%" : "bpm";
  return (
    <>
      <select
        aria-label={`${name} heart rate form`}
        value={heartRate.kind}
        onChange={(e) => {
          const kind = HEART_RATE_KINDS.find((k) => k === e.target.value);
          if (kind) onChange(DEFAULT_HEART_RATE[kind]);
        }}
      >
        {HEART_RATE_KINDS.map((k) => (
          <option key={k} value={k}>
            {HEART_RATE_KIND_LABEL[k]}
          </option>
        ))}
      </select>
      {heartRate.kind === "zone" ? (
        <span className="vb-field">
          <ZoneSelect
            label={`${name} first zone`}
            value={heartRate.from}
            onChange={(z) => onChange(range(z, heartRate.to))}
          />
          <span aria-hidden="true">to</span>
          <ZoneSelect
            label={`${name} last zone`}
            value={heartRate.to}
            onChange={(z) => onChange(range(heartRate.from, z))}
          />
        </span>
      ) : (
        <span className="vb-field">
          <input
            type="number"
            min={0}
            aria-label={`${name} heart rate from`}
            className="vb-num"
            value={heartRate.from}
            onChange={(e) =>
              onChange(
                withBpm(range(Math.round(num(e.target.value)), heartRate.to)),
              )
            }
          />
          <span aria-hidden="true">to</span>
          <input
            type="number"
            min={0}
            aria-label={`${name} heart rate to`}
            className="vb-num"
            value={heartRate.to}
            onChange={(e) =>
              onChange(
                withBpm({
                  ...heartRate,
                  to: Math.round(num(e.target.value)),
                }),
              )
            }
          />
          <span>{unit}</span>
        </span>
      )}
    </>
  );
}

function withBpm(h: HeartRateTarget): HeartRateTarget {
  return h.kind === "bpm"
    ? { ...h, targetBpm: Math.round((h.from + h.to) / 2) }
    : h;
}

function ZoneSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (zone: number) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {[1, 2, 3, 4].map((z) => (
        <option key={z} value={z}>
          Z{z}
        </option>
      ))}
    </select>
  );
}

function PowerTargetFields({
  name,
  target,
  ftp,
  onChange,
}: {
  name: string;
  target: Target;
  ftp: number | null;
  onChange: (t: Target) => void;
}) {
  if (target.kind === "steady") {
    return (
      <PowerField
        label={`${name} power`}
        value={target.value}
        unit={target.unit}
        ftp={ftp}
        onChange={(value) => onChange({ ...target, value })}
      />
    );
  }
  return (
    <>
      <PowerField
        label={`${name} ramp start`}
        value={target.from}
        unit={target.unit}
        ftp={ftp}
        onChange={(from) => onChange({ ...target, from })}
      />
      <span aria-hidden="true">to</span>
      <PowerField
        label={`${name} ramp end`}
        value={target.to}
        unit={target.unit}
        ftp={ftp}
        onChange={(to) => onChange({ ...target, to })}
      />
    </>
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
  const setHeartRate = (h: HeartRateTarget) =>
    apply((m) => setHeartRateTarget(m, at, h));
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
      <span
        className="vb-field"
        role="group"
        aria-label={`${name} target type`}
      >
        <Chip
          selected={!step.heartRate}
          label={`${name} target: Power`}
          onClick={() => apply((m) => setPowerTarget(m, at))}
        >
          Power
        </Chip>
        <Chip
          selected={Boolean(step.heartRate)}
          label={`${name} target: Heart rate`}
          onClick={() =>
            step.heartRate ? undefined : setHeartRate(DEFAULT_HEART_RATE.zone)
          }
        >
          Heart rate
        </Chip>
      </span>
      {step.heartRate ? (
        <HeartRateFields
          name={name}
          heartRate={step.heartRate}
          onChange={setHeartRate}
        />
      ) : (
        <PowerTargetFields
          name={name}
          target={target}
          ftp={ftp}
          onChange={setTarget}
        />
      )}
      {step.heartRate ? null : (
        <Chip
          selected={target.kind === "ramp"}
          onClick={() => apply((m) => toggleRamp(m, at))}
        >
          {target.kind === "ramp" ? "Make steady" : "Make Ramp"}
        </Chip>
      )}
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
      <Button
        compact
        aria-label={`Move ${name} up`}
        title="Move up"
        disabled={index === 0}
        onClick={() => apply((m) => moveBlock(m, at, -1))}
      >
        ↑
      </Button>
      <Button
        compact
        aria-label={`Move ${name} down`}
        title="Move down"
        disabled={index === count - 1}
        onClick={() => apply((m) => moveBlock(m, at, 1))}
      >
        ↓
      </Button>
      <Button
        compact
        aria-label={`Duplicate ${name}`}
        onClick={() => apply((m) => duplicateBlock(m, at))}
      >
        Duplicate
      </Button>
      {extra}
      <Button
        variant="danger"
        compact
        aria-label={`Delete ${name}`}
        onClick={() => apply((m) => deleteBlock(m, at))}
      >
        Delete
      </Button>
    </div>
  );
}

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
    <Chip
      selected={isSelected(at)}
      label={`Select ${name}`}
      onClick={() => onSelect(at)}
    >
      Select
    </Chip>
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
                    <Button
                      compact
                      aria-label={`Repeat ${name}`}
                      onClick={() => apply((m) => groupStep(m, i))}
                    >
                      Repeat
                    </Button>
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
                <Button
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
                </Button>
              </div>
              <Actions
                at={at}
                name={name}
                count={model.items.length}
                index={i}
                apply={apply}
                extra={
                  <Button onClick={() => apply((m) => ungroup(m, i))}>
                    Ungroup
                  </Button>
                }
              />
            </li>
          );
        })}
      </ol>
      <div className="vb-actions" role="group" aria-label="Add to Workout">
        <Button onClick={() => apply(addStep)}>Add Step</Button>
        <Button onClick={() => apply(addRamp)}>Add Ramp</Button>
        <Button onClick={() => apply(addRepeat)}>Add repeat</Button>
        <Button onClick={() => apply(addWarmup)}>Add warm-up</Button>
        <Button onClick={() => apply(addCooldown)}>Add cool-down</Button>
      </div>
    </div>
  );
}
