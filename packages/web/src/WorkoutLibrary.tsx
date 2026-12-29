// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup

import {
  type BuilderMode,
  findStarterWorkout,
  Library,
  type PatternId,
  type PatternSession,
  parseWorkout,
  planWorkout,
  type StoredWorkout,
  startPattern,
  type WorkoutError,
} from "@turbo/core";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
import {
  NEEDS_CONNECTION_TO_DELETE,
  WORKOUT_NOT_DELETED,
  WORKOUT_NOT_SAVED,
} from "./accountWorkouts.js";
import { askConfirm } from "./confirm.js";
import { Icon } from "./icons.js";
import { useInnerPage } from "./innerPage.js";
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
  newId = () => crypto.randomUUID(),
}: {
  onDeleteAccount?: (id: string) => Promise<void>;
  offline?: boolean;
  accountWorkouts?: readonly StoredWorkout[];
  saveNote?: string | null;
  onSaved?: (workout: StoredWorkout) => Promise<void> | void;
  library: Library;
  ftp: number | null;
  newId?: () => string;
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
  const accountIds = new Set(accountWorkouts.map((w) => w.id));
  const listed = [
    ...accountWorkouts,
    ...[...accountEdits.values()].filter((w) => !accountIds.has(w.id)),
  ]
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

  useInnerPage(async () => {
    if (!onBack) return true;
    const ok = await leave();
    if (ok) onBack();
    return ok;
  }, Boolean(onBack));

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

  const checked = (workout: StoredWorkout): StoredWorkout | null => {
    const name = workout.name.trim();
    const errs: WorkoutError[] =
      name === "" ? [{ line: 0, message: "A Workout needs a name" }] : [];
    const parsed = parseWorkout(workout.text, thresholdHeartRate);
    if (!parsed.ok) errs.push(...parsed.errors);
    if (errs.length > 0) {
      setErrors(errs);
      return null;
    }
    return { ...workout, name };
  };

  const keep = (workout: StoredWorkout) =>
    setAccountEdits((m) => new Map(m).set(workout.id, workout));

  const save = async () => {
    const workout = checked({
      id: saved ? saved.id : newId(),
      name: draft.name,
      text: draft.text,
    });
    if (!workout) return;
    keep(workout);
    show(draftOf(workout), "Saved");
    void send(workout, "Saved");
  };

  const addSaved = async (workout: StoredWorkout, done: string) => {
    try {
      await onSaved?.(workout);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : WORKOUT_NOT_SAVED);
      return;
    }
    keep(workout);
    show(draftOf(workout), done);
  };

  const duplicate = async () => {
    if (!saved || !(await leave())) return;
    const copy = checked({
      id: newId(),
      name: `${saved.name} (copy)`,
      text: saved.text,
    });
    if (copy) await addSaved(copy, `Duplicated as "${copy.name}"`);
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
    const next = listed.find((w) => w.id !== saved.id);
    show(next ? draftOf(next) : newDraft(), `Deleted "${saved.name}"`);
  };

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !(await leave())) return;
    const workout = checked({
      id: newId(),
      name: file.name.replace(/\.txt$/i, ""),
      text: await file.text(),
    });
    if (!workout) {
      setNotice(null);
      setErrors((errs) => [
        { line: 0, message: `Could not import ${file.name}` },
        ...errs,
      ]);
      return;
    }
    await addSaved(workout, `Imported "${workout.name}"`);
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
                {onDeleteAccount ? (
                  offline ? (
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
