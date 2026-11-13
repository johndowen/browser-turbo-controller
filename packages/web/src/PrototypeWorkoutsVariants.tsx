// PROTOTYPE, throwaway: four structurally different Workouts list screens.
// Mounted by WorkoutsScreen when ?variant= is not "current". They open and ride via the real handlers.
import { DURATION_BANDS, type mainZone, type Plan, ZONES } from "@turbo/core";
import { useState } from "react";
import { Button } from "./components.js";
import { PowerProfile } from "./PowerProfile.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import type { Source, View } from "./WorkoutsScreen.js";

export interface ProtoItem {
  key: string;
  name: string;
  text: string;
  view: View;
  s: { plan: Plan; load: number | null; durationSeconds: number } | null;
  zone: ReturnType<typeof mainZone>;
}

export interface ProtoProps {
  items: ProtoItem[];
  ftp: number | null;
  query: string;
  setQuery: (q: string) => void;
  source: Source;
  setSource: (s: Source) => void;
  zoneId: string | null;
  setZoneId: (z: string | null) => void;
  bandId: string | null;
  setBandId: (b: string | null) => void;
  onOpen: (view: View) => void;
  onNew: () => void;
  onRide: (w: { name: string; text: string }) => void;
}

const mins = (i: ProtoItem) =>
  i.s ? `${Math.round(i.s.durationSeconds / 60)} min` : "–";
const load = (i: ProtoItem) =>
  i.s?.load == null ? "–" : String(Math.round(i.s.load));

function Profile({ item, ftp }: { item: ProtoItem; ftp: number | null }) {
  if (!item.s) return null;
  return (
    <PowerProfile
      plan={item.s.plan}
      percent={item.s.plan.percent ?? []}
      ftp={ftp}
      colour={item.zone?.colour ?? "var(--color-accent)"}
    />
  );
}

function Search({ query, setQuery }: Pick<ProtoProps, "query" | "setQuery">) {
  return (
    <input
      type="search"
      className="pv-search"
      aria-label="Search Workouts by name"
      placeholder="Search"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
    />
  );
}

function Dot({ colour }: { colour: string }) {
  return <i ref={(el) => el?.style.setProperty("background", colour)} />;
}

function byZone(items: ProtoItem[]) {
  return ZONES.map((z) => ({
    zone: z,
    items: items.filter((i) => i.zone?.id === z.id),
  })).filter((g) => g.items.length > 0);
}

function Stats({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="pv-stats">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Cockpit(p: ProtoProps) {
  const hero = p.items[0];
  return (
    <section className="pv pv-cockpit">
      <header className="pv-top">
        <h2>Workouts</h2>
        <Search {...p} />
        <Button onClick={p.onNew}>New Workout</Button>
      </header>
      {hero ? (
        <article className="pv-hero">
          <div>
            <span className="pv-eyebrow">Next up</span>
            <h1>{hero.name}</h1>
            <Stats
              rows={[
                ["Time", mins(hero)],
                ["Load", load(hero)],
                ["Type", hero.zone?.name ?? "–"],
              ]}
            />
            <div className="pv-row">
              <Button variant="primary" onClick={() => p.onRide(hero)}>
                Ride now
              </Button>
              <Button onClick={() => p.onOpen(hero.view)}>Details</Button>
            </div>
          </div>
          <div className="pv-hero__profile">
            <Profile item={hero} ftp={p.ftp} />
          </div>
        </article>
      ) : (
        <p>No Workouts match.</p>
      )}
      {byZone(p.items.slice(1)).map((g) => (
        <section key={g.zone.id} className="pv-shelf">
          <h3>
            <Dot colour={g.zone.colour} />
            {g.zone.name}
            <small>{g.items.length}</small>
          </h3>
          <div className="pv-shelf__row">
            {g.items.map((i) => (
              <button
                type="button"
                key={i.key}
                className="pv-tile"
                onClick={() => p.onOpen(i.view)}
              >
                <strong>{i.name}</strong>
                <span>
                  {mins(i)} · Load {load(i)}
                </span>
                <Profile item={i} ftp={p.ftp} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}

function Log(p: ProtoProps) {
  return (
    <section className="pv pv-log">
      <header className="pv-top">
        <h2>Workouts</h2>
        <Button variant="primary" onClick={p.onNew}>
          New Workout
        </Button>
      </header>
      <p className="pv-sentence">
        Show{" "}
        <select
          aria-label="Source"
          value={p.source}
          onChange={(e) => p.setSource(e.target.value as Source)}
        >
          <option value="all">all</option>
          <option value="starter">starter</option>
          <option value="mine">my</option>
        </select>{" "}
        workouts of{" "}
        <select
          aria-label="Type"
          value={p.zoneId ?? ""}
          onChange={(e) => p.setZoneId(e.target.value || null)}
        >
          <option value="">any type</option>
          {ZONES.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>{" "}
        lasting{" "}
        <select
          aria-label="Duration"
          value={p.bandId ?? ""}
          onChange={(e) => p.setBandId(e.target.value || null)}
        >
          <option value="">any time</option>
          {DURATION_BANDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label} min
            </option>
          ))}
        </select>{" "}
        named <Search {...p} />
      </p>
      <table className="pv-table">
        <thead>
          <tr>
            <th>Workout</th>
            <th className="pv-num">Time</th>
            <th className="pv-num">Load</th>
            <th>Profile</th>
          </tr>
        </thead>
        {byZone(p.items).map((g) => (
          <tbody key={g.zone.id}>
            <tr className="pv-group">
              <th colSpan={4}>
                <Dot colour={g.zone.colour} />
                {g.zone.name}
              </th>
            </tr>
            {g.items.map((i) => (
              <tr key={i.key} onClick={() => p.onOpen(i.view)}>
                <td>
                  <button type="button">{i.name}</button>
                </td>
                <td className="pv-num">{mins(i)}</td>
                <td className="pv-num">{load(i)}</td>
                <td className="pv-spark">
                  <Profile item={i} ftp={p.ftp} />
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </section>
  );
}

function Board(p: ProtoProps) {
  const bands = [
    { id: null as string | null, label: "Any" },
    ...DURATION_BANDS,
  ];
  return (
    <section className="pv pv-board">
      <header className="pv-top">
        <h2>Workouts</h2>
        <fieldset className="pv-seg" aria-label="Duration">
          {bands.map((b) => (
            <button
              type="button"
              key={b.id ?? "any"}
              aria-pressed={p.bandId === b.id}
              onClick={() => p.setBandId(b.id)}
            >
              {b.label}
            </button>
          ))}
        </fieldset>
        <Search {...p} />
        <Button variant="primary" onClick={p.onNew}>
          New Workout
        </Button>
      </header>
      <div className="pv-board__cols">
        {byZone(p.items).map((g) => (
          <section
            key={g.zone.id}
            className="pv-col"
            ref={(el) => el?.style.setProperty("--zone", g.zone.colour)}
          >
            <h3>
              {g.zone.name} <small>{g.items.length}</small>
            </h3>
            {g.items.map((i) => (
              <button
                type="button"
                key={i.key}
                className="pv-mini"
                onClick={() => p.onOpen(i.view)}
              >
                <strong>{i.name}</strong>
                <span>
                  {mins(i)} · Load {load(i)}
                </span>
                <Profile item={i} ftp={p.ftp} />
              </button>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}

function Split(p: ProtoProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const sel = p.items.find((i) => i.key === picked) ?? p.items[0];
  return (
    <section className="pv pv-split">
      <aside className="pv-split__list">
        <header className="pv-top">
          <h2>Workouts</h2>
          <Button compact onClick={p.onNew}>
            New
          </Button>
        </header>
        <Search {...p} />
        <ul>
          {p.items.map((i) => (
            <li key={i.key}>
              <button
                type="button"
                aria-current={i.key === sel?.key ? "true" : undefined}
                onClick={() => setPicked(i.key)}
              >
                <Dot colour={i.zone?.colour ?? "var(--color-muted)"} />
                <span>{i.name}</span>
                <small>{mins(i)}</small>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {sel ? (
        <article className="pv-split__detail">
          <span className="pv-eyebrow">{sel.zone?.name ?? "Workout"}</span>
          <h1>{sel.name}</h1>
          <Stats
            rows={[
              ["Time", mins(sel)],
              ["Load", load(sel)],
              ["FTP", p.ftp === null ? "not set" : `${p.ftp} W`],
            ]}
          />
          <Profile item={sel} ftp={p.ftp} />
          <pre className="pv-text">{sel.text}</pre>
          <div className="pv-row">
            <Button variant="primary" onClick={() => p.onRide(sel)}>
              Ride
            </Button>
            <Button onClick={() => p.onOpen(sel.view)}>Open</Button>
          </div>
        </article>
      ) : (
        <p>No Workouts match.</p>
      )}
    </section>
  );
}

export function PrototypeWorkouts({
  variant,
  ...p
}: ProtoProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
