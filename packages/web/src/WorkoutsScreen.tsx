import {
  calculate,
  findStarterWorkout,
  type Library,
  localDay,
  parseWorkout,
  planWorkout,
  STARTER_GOALS,
  STARTER_LENGTHS,
  STARTER_WORKOUTS,
  type StarterLength,
  type StoredWorkout,
  summariseStarter,
} from "@turbo/core";
import { useState } from "react";
import { askConfirm } from "./confirm.js";
import { formatClock } from "./format.js";
import { EmptyState } from "./icons.js";
import { type PlanSource, planOnDate } from "./planning.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { WorkoutGraph } from "./WorkoutGraph.js";
import { WorkoutLibrary } from "./WorkoutLibrary.js";
import "./workouts.css";

export type Tab = "browse" | "library";
export type View =
  | { kind: "list" }
  | { kind: "detail"; source: "starter" | "saved"; id: string }
  | { kind: "edit"; id?: string; isNew: boolean };

/** Duration and Load of Workout text, with Load resolved against the Rider's FTP. */
function summarise(text: string, ftp: number | null) {
  const parsed = parseWorkout(text);
  if (!parsed.ok) return null;
  const plan = planWorkout(parsed.workout, ftp);
  const load =
    ftp === null || !plan.watts
      ? null
      : (calculate(plan.watts, ftp)?.load ?? 0);
  return { plan, load, durationSeconds: plan.durationSeconds };
}

const loadText = (load: number | null) =>
  load === null ? "Load: set your FTP" : `Load ${Math.round(load)}`;

const minutes = (seconds: number) => `${Math.round(seconds / 60)} min`;

function Graph({ text, ftp }: { text: string; ftp: number | null }) {
  const s = summarise(text, ftp);
  if (!s) return null;
  return (
    <WorkoutGraph plan={s.plan} percent={s.plan.percent ?? []} ftp={ftp} />
  );
}

/**
 * Workouts: Browse (Starter Workouts) and My Library tabs. Opening a Workout
 * shows a read-only detail; the builder only appears for Edit or New Workout.
 */
export function WorkoutsScreen({
  library,
  ftp,
  onChange,
  onRide,
  onOpenSettings,
  initialTab = "browse",
  initialView = { kind: "list" },
  initialPlanning = false,
  today = localDay(Date.now()),
}: {
  initialPlanning?: boolean;
  today?: string;
  initialTab?: Tab;
  initialView?: View;
  library: Library;
  ftp: number | null;
  onChange: () => void;
  onRide: (workout: { name: string; text: string }) => void;
  onOpenSettings: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [view, setView] = useState<View>(initialView);
  const [length, setLength] = useState<StarterLength | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [planning, setPlanning] = useState(initialPlanning);
  const [planDate, setPlanDate] = useState(today);
  const list = () => setView({ kind: "list" });

  if (view.kind === "edit") {
    return (
      <WorkoutLibrary
        library={library}
        ftp={ftp}
        onChange={onChange}
        onRide={onRide}
        onOpenSettings={onOpenSettings}
        initialId={view.id}
        startNew={view.isNew}
        onBack={list}
      />
    );
  }

  if (view.kind === "detail") {
    const starter =
      view.source === "starter" ? findStarterWorkout(view.id) : undefined;
    const saved: StoredWorkout | undefined =
      view.source === "saved" ? library.find(view.id) : undefined;
    const item = starter ?? saved;
    if (!item) {
      return (
        <section className="card">
          <button type="button" onClick={list}>
            Back to Workouts
          </button>
          <p>This Workout is no longer available.</p>
        </section>
      );
    }
    const s = summarise(item.text, ftp);
    const saveCopy = async () => {
      const copy = await library.saveStarterWorkout(item.id);
      onChange();
      if (copy) {
        setTab("library");
        setNotice(`Saved "${copy.name}" to My Library`);
        setView({ kind: "detail", source: "saved", id: copy.id });
      }
    };
    const duplicate = async () => {
      if (!saved) return;
      const copy = await library.duplicate(saved.id);
      onChange();
      if (copy) {
        setNotice(`Duplicated as "${copy.name}"`);
        setView({ kind: "detail", source: "saved", id: copy.id });
      }
    };
    const plan = async () => {
      const source: PlanSource = starter
        ? { kind: "starter", id: starter.id }
        : { kind: "saved", name: item.name, text: item.text };
      const outcome = await planOnDate(library, planDate, source, askConfirm);
      if (outcome.ok) {
        setPlanning(false);
        setNotice(`Planned "${item.name}" for ${planDate}`);
        onChange();
      } else if (!outcome.cancelled) setNotice(outcome.message);
    };
    const remove = async () => {
      if (
        !saved ||
        !(await askConfirm(`Delete "${saved.name}"? This cannot be undone.`))
      )
        return;
      await library.delete(saved.id);
      onChange();
      setNotice(`Deleted "${saved.name}"`);
      list();
    };
    return (
      <section className="card wk-detail" aria-label="Workout detail">
        <p className="wk-row">
          <button type="button" onClick={list}>
            Back to Workouts
          </button>
        </p>
        <h2 className="wk-heading">{item.name}</h2>
        <Graph text={item.text} ftp={ftp} />
        {s ? (
          <p className="wk-muted">
            {formatClock(s.durationSeconds)} · {loadText(s.load)}
          </p>
        ) : null}
        <h3 className="wk-heading">Steps</h3>
        <ol className="wk-steps">
          {(s?.plan.steps ?? []).map((step, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static read-only list
            <li key={i}>
              {step.label ? `${step.label}: ` : ""}
              {minutes(step.durationSeconds)}
            </li>
          ))}
        </ol>
        <div className="wk-actions">
          {ftp === null ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenSettings}
            >
              Set your FTP in Settings
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onRide(item)}
            >
              Ride
            </button>
          )}
          <button type="button" onClick={() => setPlanning((v) => !v)}>
            Plan
          </button>
          {starter ? (
            <button type="button" onClick={() => void saveCopy()}>
              Save to My Library
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  setView({ kind: "edit", id: item.id, isNew: false })
                }
              >
                Edit
              </button>
              <button type="button" onClick={() => void duplicate()}>
                Duplicate
              </button>
              <button type="button" onClick={() => void remove()}>
                Delete
              </button>
            </>
          )}
        </div>
        {planning ? (
          <p className="wk-row">
            <label>
              Plan for
              <input
                type="date"
                min={today}
                value={planDate}
                onChange={(e) => setPlanDate(e.target.value)}
              />
            </label>
            <button type="button" onClick={() => void plan()}>
              Add to Calendar
            </button>
          </p>
        ) : null}
        {notice ? <small className="wk-muted">{notice}</small> : null}
      </section>
    );
  }

  const shown = STARTER_WORKOUTS.filter(
    (w) => length === null || w.length === length,
  );
  return (
    <section className="wk-screen">
      <ScreenHeader library={library} screen="workouts" title="Workouts" />
      <nav aria-label="Workouts view" className="wk-tabs">
        {(["browse", "library"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              setNotice(null);
            }}
          >
            {t === "browse" ? "Browse" : "My Library"}
          </button>
        ))}
      </nav>
      {notice ? <small className="wk-muted">{notice}</small> : null}
      {tab === "browse" ? (
        <div className="card">
          <nav aria-label="Length" className="wk-row">
            <button
              type="button"
              aria-pressed={length === null}
              onClick={() => setLength(null)}
            >
              All
            </button>
            {STARTER_LENGTHS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={length === l}
                onClick={() => setLength(l)}
              >
                {l} min
              </button>
            ))}
          </nav>
          {STARTER_GOALS.map((goal) => {
            const items = shown.filter((w) => w.goal === goal);
            if (items.length === 0) return null;
            return (
              <section key={goal} aria-label={goal}>
                <h2 className="wk-heading">{goal}</h2>
                <ul className="wk-items">
                  {items.map((w) => {
                    const sum = summariseStarter(w);
                    const rel = summarise(w.text, ftp);
                    return (
                      <li key={w.id}>
                        <button
                          type="button"
                          className="wk-item"
                          onClick={() =>
                            setView({
                              kind: "detail",
                              source: "starter",
                              id: w.id,
                            })
                          }
                        >
                          <strong>{w.name}</strong>
                          <span className="wk-muted">
                            {" "}
                            {minutes(sum.durationSeconds)} ·{" "}
                            {loadText(rel ? rel.load : null)}
                          </span>
                        </button>
                        <Graph text={w.text} ftp={ftp} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <p className="wk-row">
            <button
              type="button"
              onClick={() => setView({ kind: "edit", isNew: true })}
            >
              New Workout
            </button>
          </p>
          {library.workouts.length === 0 ? (
            <EmptyState
              icon="workouts"
              title="No Workouts yet"
              actionLabel="Browse Starter Workouts"
              onAction={() => setTab("browse")}
            >
              Your own Workouts live here. Find one to start from in Browse.
            </EmptyState>
          ) : (
            <ul className="wk-items">
              {library.workouts.map((w) => {
                const s = summarise(w.text, ftp);
                return (
                  <li key={w.id}>
                    <button
                      type="button"
                      className="wk-item"
                      onClick={() =>
                        setView({ kind: "detail", source: "saved", id: w.id })
                      }
                    >
                      <strong>{w.name}</strong>
                      {s ? (
                        <span className="wk-muted">
                          {" "}
                          {minutes(s.durationSeconds)} · {loadText(s.load)}
                        </span>
                      ) : null}
                    </button>
                    <Graph text={w.text} ftp={ftp} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
