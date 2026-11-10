import {
  calculate,
  findStarterWorkout,
  type Library,
  localDay,
  mainZone,
  parseWorkout,
  planWorkout,
  STARTER_LENGTHS,
  STARTER_WORKOUTS,
  type StarterLength,
  type StoredWorkout,
  summariseStarter,
  ZONES,
} from "@turbo/core";
import { useState } from "react";
import { askConfirm } from "./confirm.js";
import { formatClock } from "./format.js";
import { Icon } from "./icons.js";
import { type PlanSource, planOnDate } from "./planning.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { WorkoutGraph } from "./WorkoutGraph.js";
import { WorkoutLibrary } from "./WorkoutLibrary.js";
import "./workouts.css";
import { Button, EmptyState, FilterBar } from "./components.js";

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
          <Button onClick={list}>Back to Workouts</Button>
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
          <Button onClick={list}>Back to Workouts</Button>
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
            <Button variant="primary" onClick={onOpenSettings}>
              Set your FTP in Settings
            </Button>
          ) : (
            <Button variant="primary" onClick={() => onRide(item)}>
              Ride
            </Button>
          )}
          <Button onClick={() => setPlanning((v) => !v)}>Plan</Button>
          {starter ? (
            <Button onClick={() => void saveCopy()}>Save to My Library</Button>
          ) : (
            <>
              <Button
                onClick={() =>
                  setView({ kind: "edit", id: item.id, isNew: false })
                }
              >
                Edit
              </Button>
              <Button onClick={() => void duplicate()}>Duplicate</Button>
              <Button onClick={() => void remove()}>Delete</Button>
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
            <Button onClick={() => void plan()}>Add to Calendar</Button>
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
      <FilterBar
        label="Workouts view"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setNotice(null);
        }}
        options={[
          { value: "browse", label: "Browse" },
          { value: "library", label: "My Library" },
        ]}
      />
      {notice ? <small className="wk-muted">{notice}</small> : null}
      {tab === "browse" ? (
        <div className="card">
          <FilterBar
            label="Length"
            value={length}
            onChange={setLength}
            options={[
              { value: null, label: "All" },
              ...STARTER_LENGTHS.map((l) => ({ value: l, label: `${l} min` })),
            ]}
          />
          {ZONES.map((zone) => {
            const items = shown.filter((w) => mainZone(w.text)?.id === zone.id);
            if (items.length === 0) return null;
            return (
              <section key={zone.id} aria-label={zone.name}>
                <h2 className="wk-heading">{zone.name}</h2>
                <ul className="wk-items">
                  {items.map((w) => {
                    const sum = summariseStarter(w);
                    const rel = summarise(w.text, ftp);
                    return (
                      <li key={w.id}>
                        <Button
                          block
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
                        </Button>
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
            <Button onClick={() => setView({ kind: "edit", isNew: true })}>
              New Workout
            </Button>
          </p>
          {library.workouts.length === 0 ? (
            <EmptyState
              icon={<Icon name="workouts" />}
              title="No Workouts yet"
              actions={
                <Button variant="primary" onClick={() => setTab("browse")}>
                  Browse Starter Workouts
                </Button>
              }
            >
              Your own Workouts live here. Find one to start from in Browse.
            </EmptyState>
          ) : (
            <ul className="wk-items">
              {library.workouts.map((w) => {
                const s = summarise(w.text, ftp);
                return (
                  <li key={w.id}>
                    <Button
                      block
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
                    </Button>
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
