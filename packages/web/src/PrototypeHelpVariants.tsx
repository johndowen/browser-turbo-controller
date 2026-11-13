// PROTOTYPE, throwaway: four structurally different Help screens.
// Mounted by HelpScreen when ?variant= is not "current". Topics are the entries' real `target`.
import { useState } from "react";
import { Button } from "./components.js";
import type { HelpEntry, HelpTarget } from "./helpEntries.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import "./prototypeDetailEditorHelpVariants.css";

export interface ProtoHelpProps {
  entries: readonly HelpEntry[];
  onBack: () => void;
  onOpen: (target: HelpTarget) => void;
}

const TOPICS: Record<HelpTarget, string> = {
  workouts: "Workouts",
  calendar: "Calendar",
  connections: "Connections",
};

function byTopic(entries: readonly HelpEntry[]) {
  return (Object.keys(TOPICS) as HelpTarget[])
    .map((t) => ({
      topic: t,
      name: TOPICS[t],
      entries: entries.filter((e) => e.target === t),
    }))
    .filter((g) => g.entries.length > 0);
}

function Answer({ e, p }: { e: HelpEntry; p: ProtoHelpProps }) {
  return (
    <>
      <p>{e.answer}</p>
      <Button onClick={() => p.onOpen(e.target)}>{e.action}</Button>
    </>
  );
}

function Cockpit(p: ProtoHelpProps) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const hits =
    needle === ""
      ? []
      : p.entries.filter((e) =>
          `${e.question} ${e.answer}`.toLowerCase().includes(needle),
        );
  return (
    <section className="pvx pvx-h-cockpit" aria-label="Help">
      <div className="pvx-strip">
        <button type="button" className="pvx-link" onClick={p.onBack}>
          ← Back
        </button>
      </div>
      <span className="pvx-eyebrow">Help</span>
      <input
        type="search"
        className="pvx-h-search"
        aria-label="Search Help"
        placeholder="What do you need?"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="pvx-h-hits" aria-live="polite">
        {needle !== "" && hits.length === 0 ? (
          <p className="pvx-muted">Nothing matches. Try a topic below.</p>
        ) : null}
        {hits.map((e) => (
          <article key={e.question} className="pvx-h-hit">
            <h2>{e.question}</h2>
            <Answer e={e} p={p} />
          </article>
        ))}
      </div>
      <h3 className="pvx-h-shelfhead">Topics</h3>
      <div className="pvx-h-shelf">
        {byTopic(p.entries).map((g) => (
          <section key={g.topic} className="pvx-h-topic">
            <h3>
              {g.name} <small>{g.entries.length}</small>
            </h3>
            {g.entries.map((e) => (
              <button
                type="button"
                key={e.question}
                className="pvx-link"
                onClick={() => setQuery(e.question)}
              >
                {e.question}
              </button>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}

function Log(p: ProtoHelpProps) {
  const groups = byTopic(p.entries);
  const id = (e: HelpEntry) => `pvx-h-${p.entries.indexOf(e)}`;
  return (
    <article className="pvx pvx-h-log" aria-label="Help">
      <button type="button" className="pvx-link" onClick={p.onBack}>
        ← Back
      </button>
      <h1>Help</h1>
      <nav aria-label="Contents" className="pvx-h-toc">
        <h2>Contents</h2>
        {groups.map((g) => (
          <div key={g.topic}>
            <b>{g.name}</b>
            <ol>
              {g.entries.map((e) => (
                <li key={e.question}>
                  <button
                    type="button"
                    className="pvx-link"
                    onClick={() =>
                      document
                        .getElementById(id(e))
                        ?.scrollIntoView({ behavior: "smooth" })
                    }
                  >
                    {e.question}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </nav>
      {groups.map((g) => (
        <section key={g.topic}>
          <h2>{g.name}</h2>
          {g.entries.map((e) => (
            <div key={e.question} id={id(e)} className="pvx-h-item">
              <h3>{e.question}</h3>
              <p>
                {e.answer}{" "}
                <button
                  type="button"
                  className="pvx-link pvx-link--strong"
                  onClick={() => p.onOpen(e.target)}
                >
                  {e.action} →
                </button>
              </p>
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}

function Board(p: ProtoHelpProps) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="pvx pvx-h-board" aria-label="Help">
      <header className="pvx-top">
        <button type="button" className="pvx-link" onClick={p.onBack}>
          ← Back
        </button>
        <h1>Help</h1>
      </header>
      {byTopic(p.entries).map((g) => (
        <section key={g.topic}>
          <h2>
            {g.name} <small>{g.entries.length}</small>
          </h2>
          <div className="pvx-h-grid">
            {g.entries.map((e) => {
              const isOpen = open === e.question;
              return (
                <div
                  key={e.question}
                  className="pvx-h-tile"
                  data-open={isOpen || undefined}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : e.question)}
                  >
                    <strong>{e.question}</strong>
                    <span aria-hidden="true">{isOpen ? "–" : "+"}</span>
                  </button>
                  {isOpen ? <Answer e={e} p={p} /> : null}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </section>
  );
}

function Split(p: ProtoHelpProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const sel = p.entries.find((e) => e.question === picked) ?? p.entries[0];
  return (
    <section className="pvx pvx-h-split" aria-label="Help">
      <header className="pvx-toolbar">
        <Button compact onClick={p.onBack}>
          Back
        </Button>
        <h1>Help</h1>
      </header>
      <div className="pvx-split">
        <aside className="pvx-split__list">
          {byTopic(p.entries).map((g) => (
            <div key={g.topic}>
              <h2>{g.name}</h2>
              <ol>
                {g.entries.map((e) => (
                  <li key={e.question}>
                    <button
                      type="button"
                      aria-current={e === sel ? "true" : undefined}
                      onClick={() => setPicked(e.question)}
                    >
                      <span>{e.question}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </aside>
        {sel ? (
          <article className="pvx-split__detail">
            <span className="pvx-eyebrow">{TOPICS[sel.target]}</span>
            <h2 className="pvx-h-split__q">{sel.question}</h2>
            <Answer e={sel} p={p} />
          </article>
        ) : null}
      </div>
    </section>
  );
}

export function PrototypeHelp({
  variant,
  ...p
}: ProtoHelpProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
