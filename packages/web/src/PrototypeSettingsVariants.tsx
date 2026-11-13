// PROTOTYPE, throwaway: four structurally different Settings screens.
// Mounted by SettingsScreen when ?variant= is not "current". Every variant arranges the host's real forms.
import { type ReactNode, useState } from "react";
import { Button } from "./components.js";
import { Icon } from "./icons.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import "./prototypeSettingsVariants.css";

export interface ProtoSettingsSection {
  id: string;
  title: string;
  summary?: string;
  body: ReactNode;
}

export interface ProtoSettingsProps {
  sections: ProtoSettingsSection[];
  /** [label, value, unit] straight from the Profile. */
  stats: [string, string, string][];
  initialId: string;
  onBack: () => void;
  onOpenHelp: () => void;
}

function Top({ p, children }: { p: ProtoSettingsProps; children?: ReactNode }) {
  return (
    <header className="pvs-top">
      <Button onClick={p.onBack}>
        <Icon name="back" /> Back
      </Button>
      <h2>Settings</h2>
      {children}
      <Button onClick={p.onOpenHelp}>Help</Button>
    </header>
  );
}

function Numbers({ stats }: { stats: ProtoSettingsProps["stats"] }) {
  return (
    <dl className="pvs-numbers">
      {stats.map(([label, value, unit]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value}
            <small>{unit}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Cockpit(p: ProtoSettingsProps) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="pvs pvs-cockpit" aria-label="Settings">
      <Top p={p} />
      <article className="pvs-hero">
        <span className="pvs-eyebrow">Rider</span>
        <Numbers stats={p.stats} />
        <Button variant="primary" onClick={() => setOpen("profile")}>
          Edit Profile
        </Button>
      </article>
      <div className="pvs-tiles">
        {p.sections.map((s) => (
          <div
            key={s.id}
            className="pvs-tile"
            data-open={open === s.id ? "true" : undefined}
          >
            <button
              type="button"
              className="pvs-tile__head"
              aria-expanded={open === s.id}
              onClick={() => setOpen(open === s.id ? null : s.id)}
            >
              <strong>{s.title}</strong>
              <span>{s.summary}</span>
            </button>
            <div className="pvs-tile__body" hidden={open !== s.id}>
              {s.body}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Log(p: ProtoSettingsProps) {
  const jump = (id: string) =>
    document
      .getElementById(`pvs-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <section className="pvs pvs-log" aria-label="Settings">
      <Top p={p} />
      <div className="pvs-log__cols">
        <nav className="pvs-toc" aria-label="Sections">
          <span className="pvs-eyebrow">Contents</span>
          <ol>
            {p.sections.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => jump(s.id)}>
                  {s.title}
                </button>
              </li>
            ))}
          </ol>
          <p>{p.stats.map(([l, v, u]) => `${l} ${v} ${u}`).join(" · ")}</p>
        </nav>
        <div className="pvs-log__page">
          {p.sections.map((s, i) => (
            <section key={s.id} id={`pvs-${s.id}`} className="pvs-chapter">
              <h3>
                <small>{i + 1}.</small> {s.title}
              </h3>
              {s.summary ? (
                <p className="pvs-chapter__sum">{s.summary}</p>
              ) : null}
              {s.body}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

function Board(p: ProtoSettingsProps) {
  const [sel, setSel] = useState(p.initialId);
  return (
    <section className="pvs pvs-board" aria-label="Settings">
      <Top p={p} />
      <div className="pvs-blocks">
        {p.stats.map(([label, value, unit]) => (
          <div key={label} className="pvs-block">
            <span>{label}</span>
            <b>
              {value} <small>{unit}</small>
            </b>
          </div>
        ))}
      </div>
      <div className="pvs-tabs" role="tablist" aria-label="Settings sections">
        {p.sections.map((s) => (
          <button
            type="button"
            key={s.id}
            role="tab"
            id={`pvs-tab-${s.id}`}
            aria-selected={sel === s.id}
            aria-controls={`pvs-panel-${s.id}`}
            onClick={() => setSel(s.id)}
          >
            {s.title}
          </button>
        ))}
      </div>
      {p.sections.map((s) => (
        <div
          key={s.id}
          role="tabpanel"
          id={`pvs-panel-${s.id}`}
          aria-labelledby={`pvs-tab-${s.id}`}
          className="pvs-panel"
          hidden={sel !== s.id}
        >
          {s.summary ? <p className="pvs-panel__sum">{s.summary}</p> : null}
          {s.body}
        </div>
      ))}
    </section>
  );
}

function Split(p: ProtoSettingsProps) {
  const [sel, setSel] = useState(p.initialId);
  return (
    <section className="pvs pvs-split" aria-label="Settings">
      <aside className="pvs-split__list">
        <Top p={p} />
        <ul>
          {p.sections.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-current={sel === s.id ? "true" : undefined}
                onClick={() => setSel(s.id)}
              >
                <strong>{s.title}</strong>
                <small>{s.summary}</small>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="pvs-split__detail">
        {p.sections.map((s) => (
          <article key={s.id} hidden={sel !== s.id}>
            <span className="pvs-eyebrow">Settings</span>
            <h1>{s.title}</h1>
            {s.body}
          </article>
        ))}
      </div>
    </section>
  );
}

export function PrototypeSettings({
  variant,
  ...p
}: ProtoSettingsProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
