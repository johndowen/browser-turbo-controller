import { useRef, useState, type ChangeEvent } from "react";
import { Library, parseWorkout, type SaveResult, type StoredWorkout, type WorkoutError } from "@turbo/core";
import { askConfirm } from "./remoteNavigation.js";
import { downloadText } from "./storage.js";
import { WorkoutEditor } from "./WorkoutEditor.js";

const EXAMPLE = `Warmup
-10m ramp 30-90%

-2m 68%

Main set 5x
-8m 98%
-4m 55%

Cooldown
-3m ramp 55-30%`;

interface Draft {
  /** null until the draft is first saved. */
  readonly id: string | null;
  readonly name: string;
  readonly text: string;
}

const newDraft = (): Draft => ({ id: null, name: "New Workout", text: EXAMPLE });
const draftOf = (w: StoredWorkout): Draft => ({ id: w.id, name: w.name, text: w.text });

/**
 * The Workout Library: a list of saved Workouts beside the editor for the one
 * selected. Edits are a draft until saved, and an invalid draft cannot be saved.
 */
export function WorkoutLibrary({
  library,
  ftp,
  onChange,
  onRide,
}: {
  library: Library;
  ftp: number | null;
  onChange: () => void;
  onRide: (workout: StoredWorkout) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => (library.workouts[0] ? draftOf(library.workouts[0]) : newDraft()));
  const [errors, setErrors] = useState<readonly WorkoutError[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const saved = draft.id === null ? undefined : library.find(draft.id);
  const dirty = !saved || saved.name !== draft.name || saved.text !== draft.text;
  const canSave = draft.name.trim() !== "" && parseWorkout(draft.text).ok && dirty;

  const show = (next: Draft, message: string | null = null) => {
    setDraft(next);
    setErrors([]);
    setNotice(message);
  };

  const leave = async () => !dirty || (await askConfirm("Discard unsaved changes to this Workout?"));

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
    if (!saved || !(await askConfirm(`Delete "${saved.name}"? This cannot be undone.`))) return;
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
      setErrors([{ line: 0, message: `Could not import ${file.name}` }, ...result.errors]);
      return;
    }
    applied(result, `Imported "${result.workout.name}"`);
  };

  return (
    <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
      <nav aria-label="Workout Library" style={{ flex: "0 0 220px" }}>
        <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>Workout Library</h2>
        <p style={{ display: "flex", gap: 6, margin: "0 0 8px" }}>
          <button type="button" onClick={() => void leave().then((ok) => ok && show(newDraft()))}>
            New
          </button>
          <button type="button" onClick={() => fileInput.current?.click()}>
            Import…
          </button>
          <input ref={fileInput} type="file" accept=".txt,text/plain" hidden onChange={importFile} />
        </p>
        {library.workouts.length === 0 ? <p style={{ color: "#6b7280" }}>No saved Workouts yet.</p> : null}
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {library.workouts.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                aria-current={w.id === draft.id ? "true" : undefined}
                onClick={() => w.id !== draft.id && void leave().then((ok) => ok && show(draftOf(w)))}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "4px 8px",
                  marginBottom: 2,
                  border: "1px solid #e2e4e8",
                  borderRadius: 4,
                  background: w.id === draft.id ? "#eef3fb" : "white",
                  fontWeight: w.id === draft.id ? 600 : 400,
                  cursor: "pointer",
                }}
              >
                {w.name}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section style={{ flex: "1 1 700px" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          <label>
            Name{" "}
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              style={{ width: 260 }}
              aria-invalid={draft.name.trim() === ""}
            />
          </label>
          <button type="button" onClick={save} disabled={!canSave}>
            Save
          </button>
          <button type="button" onClick={duplicate} disabled={!saved}>
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              if (!saved) return;
              const file = Library.exportWorkout(saved);
              downloadText(file.filename, file.text);
            }}
            disabled={!saved}
            title={saved && dirty ? "Exports the saved version" : undefined}
          >
            Export
          </button>
          <button type="button" onClick={remove} disabled={!saved}>
            Delete
          </button>
          <button
            type="button"
            onClick={() => saved && void leave().then((ok) => ok && onRide(saved))}
            disabled={!saved || ftp === null}
            title={ftp === null ? "Set your FTP before riding" : saved && dirty ? "Rides the saved version" : undefined}
          >
            Ride
          </button>
          <small style={{ color: "#6b7280" }}>
            {dirty ? (draft.name.trim() === "" ? "A Workout needs a name" : "Unsaved changes") : notice}
          </small>
        </div>
        {errors.length > 0 ? (
          <ul role="alert" style={{ color: "#c0392b", margin: "0 0 8px" }}>
            {errors.map((e, i) => (
              <li key={i}>{e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message}</li>
            ))}
          </ul>
        ) : null}
        <WorkoutEditor text={draft.text} onTextChange={(text) => setDraft({ ...draft, text })} ftp={ftp} />
      </section>
    </div>
  );
}
