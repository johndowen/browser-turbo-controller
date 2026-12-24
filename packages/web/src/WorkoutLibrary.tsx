// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  type BuilderMode,
  findStarterWorkout,
  Library,
  type PatternId,
  type PatternSession,
  parseWorkout,
  planWorkout,
  type SaveResult,
  type StoredWorkout,
  startPattern,
  type WorkoutError,
} from "@turbo/core";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
import {
  mergeWorkouts,
  NEEDS_CONNECTION_TO_DELETE,
  WORKOUT_NOT_DELETED,
  WORKOUT_NOT_SAVED,
} from "./accountWorkouts.js";
import { askConfirm } from "./confirm.js";
import { Icon } from "./icons.js";
import { PatternGallery } from "./PatternGallery.js";
import { downloadText } from "./storage.js";
import { planStats, WorkoutEditor } from "./WorkoutEditor.js";
import "./workouts.css";
import { useRiderSettings } from "./accountSettings.js";
import { Button, Card, EmptyState, StatPill } from "./components.js";
import { formatDuration } from "./format.js";

export const BLANK_PLACEHOLDER =
  "Type Steps like -10m 60%, one per line (label lines are optional)";

interface Draft {
  readonly id: string | null;
  readonly name: string;
  readonly text: string;
  readonly pattern?: PatternSession | null;
}

const newDraft = (): Draft => ({
  id: null,
  name: "New Workout",
  text: "",
});
const draftOf = (w: StoredWorkout): Draft => ({
  id: w.id,
  name: w.name,
  text: w.text,
});

export function WorkoutLibrary({
  library,
  ftp,
  onChange,
  onRide,
  onOpenSettings,
  initialId,
  startNew = false,
  onBack,
  saveNote = null,
  onSaved,
  accountWorkouts = [],
  onDeleteAccount,
  offline = false,
}: {
  onDeleteAccount?: (id: string) => Promise<void>;
  offline?: boolean;
  accountWorkouts?: readonly StoredWorkout[];
  saveNote?: string | null;
  onSaved?: (workout: StoredWorkout) => Promise<void> | void;
  library: Library;
  ftp: number | null;
  onChange: () => void;
  onRide: (workout: StoredWorkout) => void;
  onOpenSettings: () => void;
  initialId?: string | undefined;
  startNew?: boolean;
  onBack?: () => void;
}) {
  const rider = useRiderSettings(library);
  const [accountEdits, setAccountEdits] = useState<
    ReadonlyMap<string, StoredWorkout>
  >(new Map());
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(new Set());
  const listed = mergeWorkouts(library.workouts, accountWorkouts)
    .filter((w) => !removedIds.has(w.id))
    .map((w) => accountEdits.get(w.id) ?? w);
  const findListed = (id: string) => listed.find((w) => w.id === id);
  const [draft, setDraft] = useState<Draft>(() => {
    const first = initialId ? findListed(initialId) : listed[0];
    return first && !startNew ? draftOf(first) : newDraft();
  });
  const [mode, setMode] = useState<BuilderMode>(library.builderMode);
  const chooseMode = (next: BuilderMode) => {
    setMode(next);
    void library.setBuilderMode(next);
  };
  const [errors, setErrors] = useState<readonly WorkoutError[]>([]);
  const [choosing, setChoosing] = useState(startNew);
  const [edited, setEdited] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const saved = draft.id === null ? undefined : findListed(draft.id);
  const onDevice = draft.id !== null && library.find(draft.id) !== undefined;
  const dirty =
    !saved || saved.name !== draft.name || saved.text !== draft.text;
  const changeDraft = (next: Draft) => {
    setDraft(next);
    setEdited(true);
  };
  const nameMissing = draft.name.trim() === "";
  const showUnsaved = dirty && (saved !== undefined || edited || nameMissing);
  const thresholdHeartRate = rider.thresholdHeartRate;
  const canSave =
    !nameMissing && parseWorkout(draft.text, thresholdHeartRate).ok && dirty;

  const summary = useMemo(() => {
    const parsed = parseWorkout(draft.text, thresholdHeartRate);
    if (!parsed.ok) return null;
    return planStats(planWorkout(parsed.workout, ftp), ftp);
  }, [draft.text, ftp, thresholdHeartRate]);

  const show = (next: Draft, message: string | null = null) => {
    setDraft(next);
    setEdited(false);
    setChoosing(false);
    setErrors([]);
    setNotice(message);
  };

  const choosePattern = (id: PatternId) => {
    const { session, text } = startPattern(id);
    show({ id: null, name: "New Workout", text, pattern: session });
  };

  const chooseStarter = (id: string) => {
    const starter = findStarterWorkout(id);
    if (starter) show({ id: null, name: starter.name, text: starter.text });
  };

  const leave = async () =>
    !dirty || (await askConfirm("Discard unsaved changes to this Workout?"));

  const [retry, setRetry] = useState<(() => void) | null>(null);
  const send = async (workout: StoredWorkout, done: string | null) => {
    setRetry(null);
    setNotice("Saving…");
    try {
      await onSaved?.(workout);
      setNotice(done);
    } catch (e) {
      const message = e instanceof Error ? e.message : WORKOUT_NOT_SAVED;
      setNotice(message);
      if (message === WORKOUT_NOT_SAVED)
        setRetry(() => () => void send(workout, done));
    }
  };

  const applied = (result: SaveResult, message: string) => {
    onChange();
    if (result.ok) {
      show(draftOf(result.workout), message);
      if (onSaved) void send(result.workout, message);
    } else setErrors(result.errors);
  };

  const save = async () => {
    if (draft.id !== null && saved && !onDevice) {
      const workout = { id: draft.id, name: draft.name, text: draft.text };
      if (!parseWorkout(workout.text, thresholdHeartRate).ok) {
        applied({ ok: false, errors: [] }, "Saved");
        return;
      }
      setAccountEdits((m) => new Map(m).set(workout.id, workout));
      applied({ ok: true, workout }, "Saved");
      return;
    }
    const result =
      draft.id === null || !saved
        ? await library.create(draft.name, draft.text)
        : await library.update(draft.id, draft.name, draft.text);
    applied(result, "Saved");
  };

  const duplicate = async () => {
    if (!saved || !(await leave())) return;
    const copy = onDevice
      ? await library.duplicate(saved.id)
      : await library
          .create(`${saved.name} (copy)`, saved.text)
          .then((r) => (r.ok ? r.workout : null));
    onChange();
    const done = `Duplicated as "${copy?.name}"`;
    if (copy) show(draftOf(copy), done);
    if (copy && !onDevice) void send(copy, done);
  };

  const [deleteRetry, setDeleteRetry] = useState<(() => void) | null>(null);
  const remove = async () => {
    if (
      !saved ||
      !(await askConfirm(`Delete "${saved.name}"? This cannot be undone.`))
    )
      return;
    await removeConfirmed(saved);
  };
  const removeConfirmed = async (saved: StoredWorkout) => {
    setDeleteRetry(null);
    if (onDeleteAccount) {
      try {
        await onDeleteAccount(saved.id);
      } catch (e) {
        const reason = e instanceof Error ? e.message : WORKOUT_NOT_DELETED;
        const plain = reason === WORKOUT_NOT_DELETED;
        setNotice(null);
        setErrors([
          {
            line: 0,
            message: `Could not delete "${saved.name}"${plain ? "" : ` ${reason}`}`,
          },
        ]);
        if (plain) setDeleteRetry(() => () => void removeConfirmed(saved));
        return;
      }
      setRemovedIds((s) => new Set(s).add(saved.id));
    }
    await library.delete(saved.id);
    onChange();
    const next = listed.find((w) => w.id !== saved.id);
    show(next ? draftOf(next) : newDraft(), `Deleted "${saved.name}"`);
  };

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !(await leave())) return;
    const result = await library.importWorkout(file.name, await file.text());
    if (!result.ok) {
      setNotice(null);
      setErrors([
        { line: 0, message: `Could not import ${file.name}` },
        ...result.errors,
      ]);
      return;
    }
    applied(result, `Imported "${result.workout.name}"`);
  };

  return (
    <div className="wk-layout">
      <Card as="nav" aria-label="Workout Library" className="wk-list">
        <h2 className="wk-heading">Workout Library</h2>
        {onBack ? (
          <p className="wk-row">
            <Button onClick={() => void leave().then((ok) => ok && onBack())}>
              Back to Workouts
            </Button>
          </p>
        ) : null}
        <p className="wk-row">
          <Button
            onClick={() => void leave().then((ok) => ok && setChoosing(true))}
          >
            New
          </Button>
          <Button onClick={() => fileInput.current?.click()}>Import…</Button>
          <input
            ref={fileInput}
            type="file"
            accept=".txt,text/plain"
            hidden
            onChange={importFile}
          />
        </p>
        {listed.length === 0 ? (
          <EmptyState
            icon={<Icon name="workouts" />}
            title="No Workouts yet"
            actions={
              <Button variant="primary" onClick={() => setChoosing(true)}>
                Start a Workout
              </Button>
            }
          >
            Write a Workout in the editor and Save it, or import a text file.
          </EmptyState>
        ) : null}
        <ul className="wk-items">
          {listed.map((w) => (
            <li key={w.id}>
              <Button
                aria-current={w.id === draft.id ? "true" : undefined}
                onClick={() =>
                  w.id !== draft.id &&
                  void leave().then((ok) => ok && show(draftOf(w)))
                }
                block
              >
                {w.name}
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <section className="wk-main">
        {choosing ? (
          <PatternGallery
            onChoose={choosePattern}
            onChooseStarter={chooseStarter}
            onBlank={() => show({ id: null, name: "New Workout", text: "" })}
            onCancel={() => setChoosing(false)}
          />
        ) : null}
        <Card className="wk-toolbar">
          <label className="wk-name-field">
            <span className="wk-name-field__label">Name</span>
            <input
              className="wk-name"
              value={draft.name}
              onChange={(e) => changeDraft({ ...draft, name: e.target.value })}
              aria-invalid={nameMissing}
            />
          </label>
          {summary ? (
            <div className="wk-stats wk-stats--inline">
              <StatPill
                label="Duration"
                value={formatDuration(summary.durationSeconds)}
              />
              <StatPill label="Load" value={String(Math.round(summary.load))} />
            </div>
          ) : null}
          <div className="wk-actions">
            <Button
              variant="primary"
              onClick={save}
              disabled={!canSave || saveNote !== null}
            >
              {saveNote ?? "Save"}
            </Button>
            {saved ? (
              <>
                <Button onClick={duplicate}>Duplicate</Button>
                <Button
                  onClick={() => {
                    const file = Library.exportWorkout(saved);
                    downloadText(file.filename, file.text);
                  }}
                  title={dirty ? "Exports the saved version" : undefined}
                >
                  Export
                </Button>
                {onDevice || onDeleteAccount ? (
                  offline && onDeleteAccount ? (
                    <Button disabled>{NEEDS_CONNECTION_TO_DELETE}</Button>
                  ) : (
                    <Button onClick={remove}>Delete</Button>
                  )
                ) : null}
                {ftp === null ? (
                  <Button onClick={onOpenSettings}>
                    Set your FTP in Settings
                  </Button>
                ) : (
                  <Button
                    onClick={() =>
                      void leave().then((ok) => ok && onRide(saved))
                    }
                    title={dirty ? "Rides the saved version" : undefined}
                  >
                    Start ride
                  </Button>
                )}
              </>
            ) : null}
          </div>
          <small className="wk-muted wk-status">
            {showUnsaved
              ? nameMissing
                ? "A Workout needs a name"
                : "Unsaved changes"
              : notice}
          </small>
          {retry && notice === WORKOUT_NOT_SAVED ? (
            <Button onClick={retry}>Try again</Button>
          ) : null}
          {deleteRetry && errors.length > 0 ? (
            <Button onClick={deleteRetry}>Try again</Button>
          ) : null}
        </Card>
        {errors.length > 0 ? (
          <ul role="alert" className="wk-errors">
            {errors.map((e, i) => (
              <li key={i}>
                {e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message}
              </li>
            ))}
          </ul>
        ) : null}
        <WorkoutEditor
          text={draft.text}
          onTextChange={(text) => changeDraft({ ...draft, text })}
          ftp={ftp}
          thresholdHeartRate={thresholdHeartRate}
          mode={mode}
          onModeChange={chooseMode}
          placeholder={BLANK_PLACEHOLDER}
          pattern={draft.pattern ?? null}
          onPatternChange={(pattern, text) =>
            changeDraft({ ...draft, pattern, text: text ?? draft.text })
          }
        />
      </section>
    </div>
  );
}
