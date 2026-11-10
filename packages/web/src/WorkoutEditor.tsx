// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
import {
  adjustStep,
  type BlockPath,
  type BuilderMode,
  calculate,
  canRedo,
  canUndo,
  changePatternValues,
  EMPTY_EDIT_HISTORY,
  formatWorkoutModel,
  type PatternSession,
  parseWorkout,
  parseWorkoutModel,
  planWorkout,
  recordEdit,
  redoEdit,
  regeneratePattern,
  stepPaths,
  undoEdit,
  type WorkoutModel,
  ZONES,
} from "@turbo/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { lineStartOffset } from "./builderMode.js";
import { formatDuration } from "./format.js";
import { PatternPanel } from "./PatternPanel.js";
import { StepPanel } from "./StepPanel.js";
import { TextNotation } from "./TextNotation.js";
import { VisualBlocks } from "./VisualBlocks.js";
import { type StepDrag, WorkoutGraph } from "./WorkoutGraph.js";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="wk-stat">
      <span className="wk-stat__label">{label}</span>
      <b className="wk-stat__value">{value}</b>
    </div>
  );
}

/**
 * The Workout editor: as the Rider types, the notation is parsed and previewed.
 * The FTP comes from the Rider's profile; until it is set the preview is
 * percent-only. Load is shown rounded; how
 * intervals.icu displays it (it appears to truncate) is unverified.
 */
export function WorkoutEditor({
  text,
  onTextChange,
  ftp,
  pattern = null,
  onPatternChange,
  mode,
  onModeChange,
  placeholder,
}: {
  text: string;
  onTextChange: (text: string) => void;
  ftp: number | null;
  /** The Pattern this Workout was generated from, if any. */
  pattern?: PatternSession | null;
  /** New session, and the new text when it replaces the Workout's text. */
  onPatternChange?: (session: PatternSession, text: string | null) => void;
  /** The editing mode, kept by the caller so it is remembered in the Profile. */
  mode: BuilderMode;
  onModeChange: (mode: BuilderMode) => void;
  /** One-line hint shown while the text is empty. */
  placeholder?: string;
}) {
  const [fixLine, setFixLine] = useState<number | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const parsed = useMemo(() => parseWorkout(text), [text]);
  const modelResult = useMemo(() => parseWorkoutModel(text), [text]);

  // The selected Step, by place in playing order, so a bar of the graph and a block agree.
  const [selected, setSelected] = useState<number | null>(null);
  const dragBase = useRef<WorkoutModel | null>(null);
  const paths = useMemo(
    () => (modelResult.ok ? stepPaths(modelResult.model) : []),
    [modelResult],
  );
  const selectedPath: BlockPath | null =
    selected === null ? null : (paths[selected] ?? null);
  const selectPath = (at: BlockPath) => {
    const first = paths.findIndex(
      (p) => p.item === at.item && p.inner === at.inner,
    );
    setSelected(first < 0 ? null : first);
  };

  // One history for every visual edit; Text mode typing is left to the browser's undo.
  const [history, setHistory] = useState(EMPTY_EDIT_HISTORY);
  const visualChange = (next: string) => {
    if (next === text) return;
    setHistory(recordEdit(history, text));
    onTextChange(next);
  };
  const travel = (move: typeof undoEdit) => {
    const step = move(history, text);
    if (!step) return;
    setHistory(step.history);
    onTextChange(step.text);
  };
  const patternApply = (session: PatternSession, next: string | null) => {
    if (next !== null && next !== text) setHistory(recordEdit(history, text));
    onPatternChange?.(session, next);
  };
  const undo = () => travel(undoEdit);
  const redo = () => travel(redoEdit);
  useEffect(() => {
    if (mode !== "visual") return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      )
        return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) undo();
      else if ((key === "z" && e.shiftKey) || key === "y") redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const dragStep = (drag: StepDrag | null) => {
    if (!drag || !modelResult.ok) {
      dragBase.current = null;
      return;
    }
    const starting = dragBase.current === null;
    const base = (dragBase.current ??= modelResult.model);
    const at = stepPaths(base)[drag.step];
    if (!at) return;
    const next = formatWorkoutModel(
      adjustStep(
        base,
        at,
        { seconds: drag.seconds, percent: drag.percent },
        ftp,
      ),
    );
    // A whole drag is one undo step: record the text before it only once.
    if (starting) setHistory(recordEdit(history, text));
    onTextChange(next);
  };

  const chooseMode = onModeChange;

  // "Fix in Text mode": once the textarea is showing, put the caret at the error line.
  useEffect(() => {
    if (mode !== "text" || fixLine === null || !textarea.current) return;
    const at = lineStartOffset(text, fixLine);
    textarea.current.focus();
    textarea.current.setSelectionRange(at, at);
    setFixLine(null);
  }, [mode, fixLine, text]);
  const plan = useMemo(
    () => (parsed.ok ? planWorkout(parsed.workout, ftp) : null),
    [parsed, ftp],
  );
  // Stats are computed in watts when an FTP is set, otherwise in percent of FTP
  // (FTP = 100), which gives the same Load, IF, Variability and Zone times.
  const stats = useMemo(() => {
    if (!plan) return null;
    if (plan.watts && ftp !== null) return calculate(plan.watts, ftp);
    if (plan.percent) return calculate(plan.percent, 100);
    return null;
  }, [plan, ftp]);

  const power = (value: number) =>
    ftp === null ? `${Math.round(value)}%` : `${Math.round(value)} W`;

  return (
    <div className="wk-editor">
      <div className="wk-editor__notation card">
        {pattern ? (
          <PatternPanel
            session={pattern}
            text={text}
            onChange={(key, value) => {
              const change = changePatternValues(pattern, text, {
                [key]: value,
              });
              patternApply(
                change.session,
                change.kind === "regenerated" ? change.text : null,
              );
            }}
            onRegenerate={() => {
              const done = regeneratePattern(pattern);
              patternApply(done.session, done.text);
            }}
          />
        ) : null}
        <div className="wk-toggle" role="group" aria-label="Editing mode">
          <button
            type="button"
            className="btn"
            aria-pressed={mode === "visual"}
            onClick={() => chooseMode("visual")}
          >
            Visual
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === "text"}
            onClick={() => chooseMode("text")}
          >
            Text
          </button>
          {mode === "visual" ? (
            <>
              <button
                type="button"
                className="btn"
                disabled={!canUndo(history)}
                onClick={undo}
                aria-keyshortcuts="Control+Z"
              >
                Undo
              </button>
              <button
                type="button"
                className="btn"
                disabled={!canRedo(history)}
                onClick={redo}
                aria-keyshortcuts="Control+Shift+Z Control+Y"
              >
                Redo
              </button>
            </>
          ) : null}
        </div>
        {mode === "visual" ? (
          modelResult.ok ? (
            <>
              {selectedPath ? (
                <StepPanel
                  model={modelResult.model}
                  at={selectedPath}
                  ftp={ftp}
                  onTextChange={visualChange}
                />
              ) : (
                <p>
                  <small className="wk-muted">
                    Select a Step, or click a bar in the graph, to adjust it.
                  </small>
                </p>
              )}
              <VisualBlocks
                model={modelResult.model}
                ftp={ftp}
                onTextChange={visualChange}
                selected={selectedPath}
                onSelect={selectPath}
              />
            </>
          ) : (
            <div role="alert" className="wk-box wk-box--error">
              <b>The notation cannot be read</b>
              <p>
                Line {modelResult.errors[0]!.line}:{" "}
                {modelResult.errors[0]!.message}
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setFixLine(modelResult.errors[0]!.line);
                  chooseMode("text");
                }}
              >
                Fix in Text mode
              </button>
            </div>
          )
        ) : (
          <>
            <TextNotation
              text={text}
              onTextChange={onTextChange}
              ftp={ftp}
              textarea={textarea}
              placeholder={placeholder}
            />
            <p>
              <small className="wk-muted">
                Steps look like <code>-10m 58%</code>,{" "}
                <code>-10m ramp 30-80%</code> or <code>-3m 250w</code>. A
                standalone <code>Nx</code> (<code>Sets 10x</code> or just{" "}
                <code>10x</code>) repeats the Steps below it until a blank line
                or the next label.
              </small>
            </p>
          </>
        )}
        {ftp === null ? (
          <p>
            <small className="wk-muted">Set your FTP to see watts.</small>
          </p>
        ) : null}
      </div>

      <div className="wk-editor__preview card">
        {parsed.ok ? (
          <div role="status" className="wk-box wk-box--ok">
            Valid Workout
          </div>
        ) : (
          <div role="alert" className="wk-box wk-box--error">
            <b>Invalid Workout</b>
            <ul className="wk-box__list">
              {parsed.errors.map((e, i) => (
                <li key={i}>
                  Line {e.line}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {plan && !plan.percent ? (
          <p>
            Duration {formatDuration(plan.durationSeconds)}. Set your FTP to
            preview a Workout with watts Steps.
          </p>
        ) : null}

        {plan && plan.percent && stats ? (
          <>
            <div className="wk-stats">
              <Stat
                label="Duration"
                value={formatDuration(stats.durationSeconds)}
              />
              <Stat label="Load" value={String(Math.round(stats.load))} />
              <Stat
                label="Intensity (IF)"
                value={stats.intensityFactor.toFixed(2)}
              />
              <Stat label="Normalized" value={power(stats.normalizedPower)} />
              <Stat label="Average" value={power(stats.averagePower)} />
              <Stat label="Variability" value={stats.variability.toFixed(2)} />
              {ftp !== null ? (
                <>
                  <Stat label="Work" value={`${Math.round(stats.workKj)} kJ`} />
                  <Stat
                    label="Work above FTP"
                    value={`${Math.round(stats.workAboveFtpKj)} kJ`}
                  />
                </>
              ) : null}
            </div>

            <table aria-label="Time in Zones" className="wk-zones">
              <tbody>
                {ZONES.map((zone, z) => {
                  const seconds = stats.zoneSeconds[z] ?? 0;
                  const share = (seconds / stats.durationSeconds) * 100;
                  return (
                    <tr key={zone.id}>
                      <th>{zone.id}</th>
                      <td>{zone.name}</td>
                      <td>
                        <svg
                          className="wk-zone-bar"
                          viewBox="0 0 100 10"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <rect
                            className="wk-zone-bar__track"
                            width="100"
                            height="10"
                          />
                          <rect width={share} height="10" fill={zone.colour} />
                        </svg>
                      </td>
                      <td className="wk-num">{formatDuration(seconds)}</td>
                      <td className="wk-num">{share.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <WorkoutGraph
              plan={plan}
              percent={plan.percent}
              ftp={ftp}
              selectedStep={selected}
              onSelectStep={setSelected}
              {...(mode === "visual" ? { onDragStep: dragStep } : {})}
            />
            {mode === "visual" ? (
              <p>
                <small className="wk-muted">
                  Drag the top edge of the selected bar for power and its right
                  edge for time.
                </small>
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
