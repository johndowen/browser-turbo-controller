// PROTOTYPE, throwaway: four structurally different Workout editor layouts.
// WorkoutLibrary builds its real working pieces and hands them over as slots; these only arrange them.
// The editor slot is the real <WorkoutEditor>; its two cards (.wk-editor__notation, .wk-editor__preview)
// are placed into each variant's grid by CSS (display: contents on .wk-editor).
import type { ReactNode } from "react";
import { formatDuration } from "./format.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import type { planStats } from "./WorkoutEditor.js";
import "./prototypeDetailEditorHelpVariants.css";

export interface ProtoEditorProps {
  back: ReactNode;
  library: ReactNode;
  gallery: ReactNode;
  name: ReactNode;
  stats: ReactNode;
  save: ReactNode;
  duplicate: ReactNode;
  exportFile: ReactNode;
  remove: ReactNode;
  ride: ReactNode;
  status: ReactNode;
  errors: ReactNode;
  editor: ReactNode;
  summary: ReturnType<typeof planStats>;
  ftp: number | null;
}

function Lib({ p }: { p: ProtoEditorProps }) {
  return (
    <details className="pvx-lib">
      <summary>Workout Library</summary>
      {p.library}
    </details>
  );
}

const power = (p: ProtoEditorProps, v: number) =>
  p.ftp === null ? `${Math.round(v)}%` : `${Math.round(v)} W`;

function facts(p: ProtoEditorProps): [string, string][] {
  const s = p.summary;
  if (!s) return [];
  return [
    ["Duration", formatDuration(s.durationSeconds)],
    ["Load", String(Math.round(s.load))],
    ["Intensity", s.intensityFactor.toFixed(2)],
    ["Normalized", power(p, s.normalizedPower)],
    ["Average", power(p, s.averagePower)],
  ];
}

function Cockpit(p: ProtoEditorProps) {
  return (
    <div className="pvx pvx-e pvx-e-cockpit">
      <div className="pvx-strip">
        {p.back}
        <span className="pvx-strip__gap" />
        <Lib p={p} />
      </div>
      {p.gallery}
      <div className="pvx-e-cockpit__head">
        <div className="pvx-e-name">{p.name}</div>
        <dl className="pvx-stats">
          {facts(p)
            .slice(0, 3)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
      </div>
      {p.errors}
      <div className="pvx-e-grid">{p.editor}</div>
      <footer className="pvx-e-bar">
        {p.status}
        <span className="pvx-strip__gap" />
        {p.duplicate}
        {p.exportFile}
        {p.remove}
        {p.ride}
        {p.save}
      </footer>
    </div>
  );
}

function Log(p: ProtoEditorProps) {
  const f = facts(p);
  return (
    <article className="pvx pvx-e pvx-e-log">
      <div className="pvx-e-actions">{p.back}</div>
      {p.gallery}
      <div className="pvx-e-name">{p.name}</div>
      <p className="pvx-lede">
        {p.summary ? (
          <>
            As written, this Workout lasts <b>{f[0]?.[1]}</b> for a Load of{" "}
            <b>{f[1]?.[1]}</b>, at an intensity of <b>{f[2]?.[1]}</b>, averaging{" "}
            <b>{f[4]?.[1]}</b> ({f[3]?.[1]} normalized).
          </>
        ) : (
          "Write Steps below and the numbers for this Workout appear here."
        )}{" "}
        {p.status}
      </p>
      {p.errors}
      <div className="pvx-e-grid">{p.editor}</div>
      <div className="pvx-e-actions pvx-e-actions--end">
        {p.save}
        {p.ride}
        {p.duplicate}
        {p.exportFile}
        {p.remove}
      </div>
      <Lib p={p} />
    </article>
  );
}

function Board(p: ProtoEditorProps) {
  return (
    <div className="pvx pvx-e pvx-e-board">
      <header className="pvx-top">
        {p.back}
        <Lib p={p} />
        <span className="pvx-strip__gap" />
        <div
          className="pvx-seg pvx-seg--slots"
          role="toolbar"
          aria-label="Workout actions"
        >
          {p.save}
          {p.ride}
          {p.duplicate}
          {p.exportFile}
          {p.remove}
        </div>
      </header>
      {p.gallery}
      <div className="pvx-tiles">
        <div className="pvx-tile pvx-tile--name">
          {p.name}
          {p.status}
        </div>
        {facts(p).map(([k, v]) => (
          <div key={k} className="pvx-tile">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {p.errors}
      <div className="pvx-e-grid">{p.editor}</div>
    </div>
  );
}

function Split(p: ProtoEditorProps) {
  return (
    <div className="pvx pvx-e pvx-e-split">
      <header className="pvx-toolbar">
        {p.back}
        <div className="pvx-e-name">{p.name}</div>
        {p.stats}
        {p.status}
        <span className="pvx-strip__gap" />
        {p.duplicate}
        {p.exportFile}
        {p.remove}
        {p.ride}
        {p.save}
      </header>
      {p.gallery}
      {p.errors}
      <div className="pvx-e-grid">{p.editor}</div>
      <Lib p={p} />
    </div>
  );
}

export function PrototypeEditor({
  variant,
  ...p
}: ProtoEditorProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
