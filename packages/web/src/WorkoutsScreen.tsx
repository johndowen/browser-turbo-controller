import {
  calculate,
  DURATION_BANDS,
  durationBand,
  findStarterWorkout,
  hasHeartRateStep,
  type Library,
  localDay,
  mainZone,
  type PowerAdvice,
  parseWorkout,
  planWorkout,
  STARTER_WORKOUTS,
  type StoredWorkout,
  WORKOUT_TYPES,
  workoutType,
} from "@turbo/core";
import { type ReactNode, useState } from "react";
import { PLAN_NOT_SAVED } from "./accountPlans.js";
import { riderSettings, useRiderSettings } from "./accountSettings.js";
import {
  NEEDS_CONNECTION_TO_DELETE,
  WORKOUT_NOT_DELETED,
  WORKOUT_NOT_SAVED,
} from "./accountWorkouts.js";
import { askConfirm } from "./confirm.js";
import { formatClock } from "./format.js";
import { Icon } from "./icons.js";
import { useInnerPage } from "./innerPage.js";
import { PowerProfile } from "./PowerProfile.js";
import { type PlanSource, planOnDate } from "./planning.js";
import { HeaderAction, ScreenHeader } from "./ScreenHeader.js";
import { WeakestAreaRow } from "./WeakestArea.js";
import { WorkoutGraph } from "./WorkoutGraph.js";
import { WorkoutLibrary } from "./WorkoutLibrary.js";
import {
  CLEARED_FILTERS,
  type Source,
  useSessionFilter,
} from "./workoutFilters.js";
import "./workouts.css";
import { CreatedWith } from "./CreatedWith.js";
import { Button, Card, Chip, EmptyState } from "./components.js";
import { zoneEdge } from "./zoneColour.js";

export { CLEARED_FILTERS, type Source };

interface CardContent {
  key: string;
  name: string;
  text: string;
  purpose?: string;
  typeId?: string | undefined;
  createdWith?: string | null | undefined;
}
interface PickerCard extends CardContent {
  pick: PlanSource;
}
interface LibraryCard extends CardContent {
  view: View;
}
export type View =
  | { kind: "list" }
  | { kind: "detail"; source: "starter" | "saved"; id: string }
  | { kind: "edit"; id?: string; isNew: boolean };

function summarise(
  text: string,
  ftp: number | null,
  thresholdHeartRate: number | null,
) {
  const parsed = parseWorkout(text, thresholdHeartRate);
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

export function Graph({
  text,
  ftp,
  thresholdHeartRate,
}: {
  text: string;
  ftp: number | null;
  thresholdHeartRate: number | null;
}) {
  const s = summarise(text, ftp, thresholdHeartRate);
  if (!s) return null;
  return (
    <WorkoutGraph plan={s.plan} percent={s.plan.percent ?? []} ftp={ftp} />
  );
}

function WorkoutCard({
  card: c,
  ftp,
  thresholdHeartRate,
  onSelect,
}: {
  card: CardContent;
  ftp: number | null;
  thresholdHeartRate: number | null;
  onSelect: () => void;
}) {
  const s = summarise(c.text, ftp, thresholdHeartRate);
  const zone =
    c.typeId !== undefined
      ? workoutType(c.typeId)
      : mainZone(c.text, ftp, thresholdHeartRate);
  const heartRate = hasHeartRateStep(c.text, thresholdHeartRate);
  return (
    <Card compact className="wk-workout" onSelect={onSelect}>
      <span className="wk-workout__head">
        <strong className="wk-workout__name">{c.name}</strong>
        <Icon name="arrow-up-right" />
      </span>
      <CreatedWith name={c.createdWith} />
      {c.purpose ? (
        <span className="wk-muted wk-workout__purpose">{c.purpose}</span>
      ) : null}
      <span className="wk-muted">
        {s ? `${minutes(s.durationSeconds)} · ${loadText(s.load)}` : null}
      </span>
      {s ? (
        <PowerProfile
          plan={s.plan}
          percent={s.plan.percent ?? []}
          ftp={ftp}
          colour={zone?.colour ?? "var(--color-accent)"}
        />
      ) : null}
      {zone || heartRate ? (
        <span className="wk-tags">
          {zone ? (
            <span
              className="wk-zone-pill"
              ref={(el) => {
                el?.style.setProperty("--zone", zone.colour);
                el?.style.setProperty("--zone-edge", zoneEdge(zone.colour));
              }}
            >
              {zone.name}
            </span>
          ) : null}
          {heartRate ? (
            <span className="wk-zone-pill wk-heart-rate-tag">Heart rate</span>
          ) : null}
        </span>
      ) : null}
    </Card>
  );
}

export const addToCalendar = planOnDate;

export function WorkoutPicker({
  library,
  ftp,
  initialQuery = "",
  initialSource = "all",
  accountWorkouts = [],
  onPick,
}: {
  accountWorkouts?: readonly StoredWorkout[];
  library: Library;
  ftp: number | null;
  initialQuery?: string;
  initialSource?: Source;
  onPick: (source: PlanSource) => void;
}) {
  const [source, setSource] = useState<Source>(initialSource);
  const [query, setQuery] = useState(initialQuery);
  const thresholdHeartRate =
    useRiderSettings(library).thresholdHeartRate ?? null;
  const needle = query.trim().toLowerCase();
  const cards: PickerCard[] = [
    ...(source === "mine"
      ? []
      : STARTER_WORKOUTS.map((w) => ({
          key: `starter:${w.id}`,
          name: w.name,
          text: w.text,
          purpose: w.purpose,
          typeId: w.type,
          pick: { kind: "starter", id: w.id } as const,
        }))),
    ...(source === "starter"
      ? []
      : accountWorkouts.map((w) => ({
          key: `saved:${w.id}`,
          name: w.name,
          text: w.text,
          typeId: undefined,
          createdWith: w.createdWith,
          pick: { kind: "saved", name: w.name, text: w.text } as const,
        }))),
  ].filter((c) => needle === "" || c.name.toLowerCase().includes(needle));
  return (
    <div className="wk-picker">
      <div className="wk-controls">
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own border and legend */}
        <div role="group" aria-label="Source" className="wk-segmented">
          {(
            [
              ["all", "All"],
              ["starter", "Starter"],
              ["mine", "Mine"],
            ] as const
          ).map(([value, label]) => (
            <Chip
              key={value}
              className="wk-segmented__option"
              selected={source === value}
              onClick={() => setSource(value)}
            >
              {label}
            </Chip>
          ))}
        </div>
        <label className="wk-searchbox">
          <Icon name="search" />
          <input
            type="search"
            className="wk-search"
            aria-label="Search Workouts by name"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {cards.length === 0 ? (
        <p className="wk-muted">No Workouts match</p>
      ) : (
        <ul className="wk-grid">
          {cards.map((c) => (
            <li key={c.key}>
              <WorkoutCard
                card={c}
                ftp={ftp}
                thresholdHeartRate={thresholdHeartRate}
                onSelect={() => onPick(c.pick)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function WorkoutsScreen({
  library,
  ftp,
  onChange,
  onRide,
  onOpenSettings,
  initialSource,
  initialQuery,
  initialZone,
  initialBand,
  initialView = { kind: "list" },
  initialPlanning = false,
  today = localDay(Date.now()),
  accountWorkouts = [],
  planLibrary,
  saveNote = null,
  onSaved,
  newId = () => crypto.randomUUID(),
  onDeleteAccount,
  offline = false,
  weakest = null,
}: {
  weakest?: PowerAdvice | null;
  accountWorkouts?: readonly StoredWorkout[];
  planLibrary?: Library;
  saveNote?: string | null;
  onSaved?: (workout: StoredWorkout) => Promise<void> | void;
  newId?: () => string;
  onDeleteAccount?: ((id: string) => Promise<void>) | undefined;
  offline?: boolean;
  initialPlanning?: boolean;
  today?: string;
  initialSource?: Source;
  initialQuery?: string;
  initialZone?: string | null;
  initialBand?: string | null;
  initialView?: View;
  library: Library;
  ftp: number | null;
  onChange: () => void;
  onRide: (workout: { name: string; text: string }) => void;
  onOpenSettings: () => void;
}) {
  const [source, setSource] = useSessionFilter("source", initialSource);
  const [query, setQuery] = useSessionFilter("query", initialQuery);
  const [zoneId, setZoneId] = useSessionFilter("zone", initialZone);
  const [heartRateOnly, setHeartRateOnly] = useSessionFilter("heartRate");
  const [bandId, setBandId] = useSessionFilter("band", initialBand);
  const [view, setView] = useState<View>(initialView);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryPlan, setRetryPlan] = useState(false);
  const [planning, setPlanning] = useState(initialPlanning);
  const [planDate, setPlanDate] = useState(today);
  const thresholdHeartRate = library
    ? (riderSettings(library).thresholdHeartRate ?? null)
    : null;
  const list = () => setView({ kind: "list" });
  useInnerPage(list, view.kind === "detail");

  if (view.kind === "edit") {
    return (
      <WorkoutLibrary
        library={library}
        ftp={ftp}
        onRide={onRide}
        onOpenSettings={onOpenSettings}
        newId={newId}
        initialId={view.id}
        startNew={view.isNew}
        onBack={list}
        saveNote={saveNote}
        offline={offline}
        {...(onDeleteAccount ? { onDeleteAccount } : {})}
        accountWorkouts={accountWorkouts}
        {...(onSaved ? { onSaved } : {})}
      />
    );
  }

  if (view.kind === "detail") {
    const starter =
      view.source === "starter" ? findStarterWorkout(view.id) : undefined;
    const saved: StoredWorkout | undefined =
      view.source === "saved"
        ? accountWorkouts.find((w) => w.id === view.id)
        : undefined;
    const item = starter ?? saved;
    if (!item) {
      return (
        <Card as="section">
          <Button onClick={list}>Back to Workouts</Button>
          <p>This Workout is no longer available.</p>
        </Card>
      );
    }
    const s = summarise(item.text, ftp, thresholdHeartRate);
    const saveNew = async (
      name: string,
      text: string,
      done: (saved: string) => string,
    ) => {
      const copy = { id: newId(), name, text };
      try {
        await onSaved?.(copy);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : WORKOUT_NOT_SAVED);
        return;
      }
      setSource("mine");
      setNotice(done(copy.name));
      setView({ kind: "detail", source: "saved", id: copy.id });
    };
    const saveCopy = () =>
      saveNew(item.name, item.text, (n) => `Saved "${n}" to Workout Library`);
    const duplicate = () =>
      saveNew(`${item.name} (copy)`, item.text, (n) => `Duplicated as "${n}"`);
    const plan = async () => {
      const source: PlanSource = starter
        ? { kind: "starter", id: starter.id }
        : { kind: "saved", name: item.name, text: item.text };
      const outcome = await addToCalendar(
        planLibrary ?? library,
        planDate,
        source,
        askConfirm,
      );
      if (outcome.ok) {
        setPlanning(false);
        setNotice(`Planned "${item.name}" for ${planDate}`);
        onChange();
      } else if (!outcome.cancelled) {
        setNotice(outcome.message);
        setRetryPlan(outcome.message === PLAN_NOT_SAVED);
      }
    };
    const remove = async () => {
      if (
        !saved ||
        !(await askConfirm(`Delete "${saved.name}"? This cannot be undone.`))
      )
        return;
      try {
        await onDeleteAccount?.(saved.id);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : WORKOUT_NOT_DELETED);
        return;
      }
      setNotice(`Deleted "${saved.name}"`);
      list();
    };
    let deleteButton: ReactNode = null;
    if (onDeleteAccount && offline) {
      deleteButton = <Button disabled>{NEEDS_CONNECTION_TO_DELETE}</Button>;
    } else if (onDeleteAccount) {
      deleteButton = <Button onClick={() => void remove()}>Delete</Button>;
    }
    return (
      <Card as="section" className="wk-detail" aria-label="Workout detail">
        <p className="wk-row">
          <Button onClick={list}>Back to Workouts</Button>
        </p>
        <h2 className="wk-heading">{item.name}</h2>
        {starter ? <p className="wk-muted">{starter.purpose}</p> : null}
        <Graph
          text={item.text}
          ftp={ftp}
          thresholdHeartRate={thresholdHeartRate}
        />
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
            <Button onClick={() => void saveCopy()}>
              Save to Workout Library
            </Button>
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
              {deleteButton}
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
        {retryPlan && notice === PLAN_NOT_SAVED ? (
          <Button onClick={() => void plan()}>Try again</Button>
        ) : null}
      </Card>
    );
  }

  const needle = query.trim().toLowerCase();
  const zonesInUse = new Set([
    ...STARTER_WORKOUTS.map((w) => w.type),
    ...accountWorkouts.map(
      (w) => mainZone(w.text, ftp, thresholdHeartRate)?.id,
    ),
  ]);
  const cards: LibraryCard[] = [
    ...(source === "mine"
      ? []
      : STARTER_WORKOUTS.map((w) => ({
          key: `starter:${w.id}`,
          view: { kind: "detail", source: "starter", id: w.id } as const,
          name: w.name,
          text: w.text,
          purpose: w.purpose,
          typeId: w.type,
        }))),
    ...(source === "starter"
      ? []
      : accountWorkouts.map((w) => ({
          key: `saved:${w.id}`,
          view: { kind: "detail", source: "saved", id: w.id } as const,
          name: w.name,
          text: w.text,
          typeId: undefined,
          createdWith: w.createdWith,
        }))),
  ].filter((c) => {
    if (needle !== "" && !c.name.toLowerCase().includes(needle)) return false;
    if (
      zoneId !== null &&
      (c.typeId ?? mainZone(c.text, ftp, thresholdHeartRate)?.id) !== zoneId
    )
      return false;
    if (heartRateOnly !== null && !hasHeartRateStep(c.text, thresholdHeartRate))
      return false;
    if (bandId === null) return true;
    const s = summarise(c.text, ftp, thresholdHeartRate);
    return s !== null && durationBand(s.durationSeconds).id === bandId;
  });
  const filtering =
    needle !== "" ||
    zoneId !== null ||
    heartRateOnly !== null ||
    bandId !== null;
  const clearFilters = () => {
    setQuery(CLEARED_FILTERS.query);
    setSource(CLEARED_FILTERS.source);
    setZoneId(CLEARED_FILTERS.zone);
    setHeartRateOnly(CLEARED_FILTERS.heartRate);
    setBandId(CLEARED_FILTERS.band);
  };
  const activeTags: { label: string; remove: () => void }[] = [
    ...(zoneId !== null
      ? [
          {
            label: workoutType(zoneId)?.name ?? zoneId,
            remove: () => setZoneId(null),
          },
        ]
      : []),
    ...(bandId !== null
      ? [
          {
            label: DURATION_BANDS.find((b) => b.id === bandId)?.label ?? bandId,
            remove: () => setBandId(null),
          },
        ]
      : []),
    ...(heartRateOnly !== null
      ? [{ label: "Heart rate", remove: () => setHeartRateOnly(null) }]
      : []),
  ];
  return (
    <section className="wk-screen">
      <ScreenHeader
        title="Workouts"
        action={
          <HeaderAction
            label="New Workout"
            icon="plus"
            onClick={() => setView({ kind: "edit", isNew: true })}
          />
        }
      />
      <div className="wk-controls">
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own border and legend */}
        <div role="group" aria-label="Source" className="wk-segmented">
          {(
            [
              ["all", "All"],
              ["starter", "Starter"],
              ["mine", "Mine"],
            ] as const
          ).map(([value, label]) => (
            <Chip
              key={value}
              className="wk-segmented__option"
              selected={source === value}
              onClick={() => {
                setSource(value);
                setNotice(null);
              }}
            >
              {label}
            </Chip>
          ))}
        </div>
        <label className="wk-searchbox">
          <Icon name="search" />
          <input
            type="search"
            className="wk-search"
            aria-label="Search Workouts by name"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="wk-filters">
        <select
          className="wk-select"
          aria-label="Type"
          value={zoneId ?? ""}
          onChange={(e) => setZoneId(e.target.value || null)}
        >
          <option value="">Type</option>
          {WORKOUT_TYPES.map((z) => (
            <option key={z.id} value={z.id} disabled={!zonesInUse.has(z.id)}>
              {z.name}
            </option>
          ))}
        </select>
        <select
          className="wk-select"
          aria-label="Duration"
          value={bandId ?? ""}
          onChange={(e) => setBandId(e.target.value || null)}
        >
          <option value="">Duration</option>
          {DURATION_BANDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <select
          className="wk-select"
          aria-label="Heart rate"
          value={heartRateOnly ?? ""}
          onChange={(e) => setHeartRateOnly(e.target.value || null)}
        >
          <option value="">Heart rate</option>
          <option value="hr">With HR</option>
        </select>
      </div>
      {activeTags.length > 0 ? (
        <ul className="wk-tags-active" aria-label="Active filters">
          {activeTags.map((t) => (
            <li key={t.label}>
              <Chip
                className="wk-filter-tag"
                selected
                label={`Remove ${t.label}`}
                onClick={t.remove}
              >
                {t.label} ×
              </Chip>
            </li>
          ))}
        </ul>
      ) : null}
      <WeakestAreaRow
        advice={weakest}
        onOpen={(source, id) => setView({ kind: "detail", source, id })}
      />
      <hr className="wk-divider" />
      <div className="wk-library-heading">
        <h3>Workout library</h3>
        <span className="wk-muted">
          Ready-made sessions · select a workout to explore
        </span>
      </div>
      {notice ? <small className="wk-muted">{notice}</small> : null}
      {cards.length === 0 ? (
        <EmptyState
          icon={<Icon name="workouts" />}
          title={
            filtering ? "No Workouts match" : "No Workouts of your own yet"
          }
          actions={
            <Button onClick={clearFilters}>
              {zoneId !== null || heartRateOnly !== null || bandId !== null
                ? "Clear filters"
                : "Show all Workouts"}
            </Button>
          }
        >
          {filtering
            ? "Try different filters, or show every Workout."
            : "Your own Workouts live here. Save a Starter Workout to begin."}
        </EmptyState>
      ) : (
        <ul className="wk-grid">
          {cards.map((c) => (
            <li key={c.key}>
              <WorkoutCard
                card={c}
                ftp={ftp}
                thresholdHeartRate={thresholdHeartRate}
                onSelect={() => setView(c.view)}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="wk-muted wk-footnote">
        {ftp === null
          ? "Set your FTP in Settings to see power profiles against it."
          : `Power profiles are relative to your FTP of ${ftp} W.`}
      </p>
    </section>
  );
}
