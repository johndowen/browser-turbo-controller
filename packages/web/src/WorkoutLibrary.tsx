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
import { askConfirm } from "./confirm.js";
import { Icon } from "./icons.js";
import { PatternGallery } from "./PatternGallery.js";
import { PrototypeEditor } from "./PrototypeEditorVariants.js";
import { useProtoVariant } from "./PrototypeVariantSwitcher.js";
import { downloadText } from "./storage.js";
import { planStats, WorkoutEditor } from "./WorkoutEditor.js";
import "./workouts.css";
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
}: {
  library: Library;
  ftp: number | null;
  onChange: () => void;
  onRide: (workout: StoredWorkout) => void;
  onOpenSettings: () => void;
  initialId?: string | undefined;
  startNew?: boolean;
  onBack?: () => void;
}) {
  const protoVariant = useProtoVariant();
  const [draft, setDraft] = useState<Draft>(() => {
    const first = initialId ? library.find(initialId) : library.workouts[0];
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

  const saved = draft.id === null ? undefined : library.find(draft.id);
  const dirty =
    !saved || saved.name !== draft.name || saved.text !== draft.text;
  const changeDraft = (next: Draft) => {
    setDraft(next);
    setEdited(true);
  };
  const nameMissing = draft.name.trim() === "";
  const showUnsaved = dirty && (saved !== undefined || edited || nameMissing);
  const canSave = !nameMissing && parseWorkout(draft.text).ok && dirty;

  const summary = useMemo(() => {
    const parsed = parseWorkout(draft.text);
    if (!parsed.ok) return null;
    return planStats(planWorkout(parsed.workout, ftp), ftp);
  }, [draft.text, ftp]);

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

  const applied = (result: SaveResult, message: string) => {
    onChange();
    if (result.ok) show(draftOf(result.workout), message);
    else setErrors(result.errors);
  };

  const save = async () => {
    const result =
      draft.id === null || !saved
        ? await library.create(draft.name, draft.text)
        : await library.update(draft.id, draft.name, draft.text);
    applied(result, "Saved");
  };

  const duplicate = async () => {
    if (!saved || !(await leave())) return;
    const copy = await library.duplicate(saved.id);
    onChange();
    if (copy) show(draftOf(copy), `Duplicated as "${copy.name}"`);
  };

  const remove = async () => {
    if (
      !saved ||
      !(await askConfirm(`Delete "${saved.name}"? This cannot be undone.`))
    )
      return;
    await library.delete(saved.id);
    onChange();
    const next = library.workouts[0];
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

  const backButton = onBack ? (
    <Button onClick={() => void leave().then((ok) => ok && onBack())}>
      Back to Workouts
    </Button>
  ) : null;
  const libraryNav = (withBack: boolean) => (
    <Card as="nav" aria-label="Workout Library" className="wk-list">
      <h2 className="wk-heading">Workout Library</h2>
      {withBack && backButton ? <p className="wk-row">{backButton}</p> : null}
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
      {library.workouts.length === 0 ? (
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
        {library.workouts.map((w) => (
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
  );
  const gallery = choosing ? (
    <PatternGallery
      onChoose={choosePattern}
      onChooseStarter={chooseStarter}
      onBlank={() => show({ id: null, name: "New Workout", text: "" })}
      onCancel={() => setChoosing(false)}
    />
  ) : null;
  const nameField = (
    <label className="wk-name-field">
      <span className="wk-name-field__label">Name</span>
      <input
        className="wk-name"
        value={draft.name}
        onChange={(e) => changeDraft({ ...draft, name: e.target.value })}
        aria-invalid={nameMissing}
      />
    </label>
  );
  const statsPills = summary ? (
    <div className="wk-stats wk-stats--inline">
      <StatPill
        label="Duration"
        value={formatDuration(summary.durationSeconds)}
      />
      <StatPill label="Load" value={String(Math.round(summary.load))} />
    </div>
  ) : null;
  const saveButton = (
    <Button variant="primary" onClick={save} disabled={!canSave}>
      Save
    </Button>
  );
  const duplicateButton = saved ? (
    <Button onClick={duplicate}>Duplicate</Button>
  ) : null;
  const exportButton = saved ? (
    <Button
      onClick={() => {
        const file = Library.exportWorkout(saved);
        downloadText(file.filename, file.text);
      }}
      title={dirty ? "Exports the saved version" : undefined}
    >
      Export
    </Button>
  ) : null;
  const deleteButton = saved ? <Button onClick={remove}>Delete</Button> : null;
  const rideButton = !saved ? null : ftp === null ? (
    <Button onClick={onOpenSettings}>Set your FTP in Settings</Button>
  ) : (
    <Button
      onClick={() => void leave().then((ok) => ok && onRide(saved))}
      title={dirty ? "Rides the saved version" : undefined}
    >
      Start ride
    </Button>
  );
  const status = (
    <small className="wk-muted wk-status">
      {showUnsaved
        ? nameMissing
          ? "A Workout needs a name"
          : "Unsaved changes"
        : notice}
    </small>
  );
  const errorList =
    errors.length > 0 ? (
      <ul role="alert" className="wk-errors">
        {errors.map((e, i) => (
          <li key={i}>
            {e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message}
          </li>
        ))}
      </ul>
    ) : null;
  const editor = (
    <WorkoutEditor
      text={draft.text}
      onTextChange={(text) => changeDraft({ ...draft, text })}
      ftp={ftp}
      mode={mode}
      onModeChange={chooseMode}
      placeholder={BLANK_PLACEHOLDER}
      pattern={draft.pattern ?? null}
      onPatternChange={(pattern, text) =>
        changeDraft({ ...draft, pattern, text: text ?? draft.text })
      }
    />
  );

  if (protoVariant !== "current") {
    return (
      <PrototypeEditor
        variant={protoVariant}
        back={backButton}
        library={libraryNav(false)}
        gallery={gallery}
        name={nameField}
        stats={statsPills}
        save={saveButton}
        duplicate={duplicateButton}
        exportFile={exportButton}
        remove={deleteButton}
        ride={rideButton}
        status={status}
        errors={errorList}
        editor={editor}
        summary={summary}
        ftp={ftp}
      />
    );
  }

  return (
    <div className="wk-layout">
      {libraryNav(true)}

      <section className="wk-main">
        {gallery}
        <Card className="wk-toolbar">
          {nameField}
          {statsPills}
          <div className="wk-actions">
            {saveButton}
            {duplicateButton}
            {exportButton}
            {deleteButton}
            {rideButton}
          </div>
          {status}
        </Card>
        {errorList}
        {editor}
      </section>
    </div>
  );
}
