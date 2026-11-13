// PROTOTYPE, throwaway: four structurally different Devices screens.
// Mounted by DevicesScreen when ?variant= is not "current". All actions are the host's real handlers.
import type { DeviceKind, KnownDevice, SearchHelp } from "@turbo/core";
import { type ReactNode, useState } from "react";
import { Button, StatusPill } from "./components.js";
import {
  ADAPTER_MESSAGE,
  ADAPTER_STEPS,
  type KindStatus,
} from "./devicesModel.js";
import { Icon, type IconName } from "./icons.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import "./prototypeDevicesVariants.css";

type Tone = "ok" | "busy" | "idle";

export interface ProtoDeviceRow {
  kind: DeviceKind;
  label: string;
  icon: IconName;
  desc: string;
  status: KindStatus;
  tone: Tone;
  connectedName: string | null;
  error: string | null;
  paused: readonly KnownDevice[];
  help: SearchHelp | null;
  known: readonly KnownDevice[];
}

export interface ProtoDevicesProps {
  rows: ProtoDeviceRow[];
  pairedCount: number;
  firstToPair: DeviceKind | null;
  pairing: DeviceKind | null;
  supported: boolean;
  unsupportedMessage: string;
  adapterDown: boolean;
  steps: readonly (readonly [string, string])[];
  onBack?: (() => void) | undefined;
  onPair: (kind: DeviceKind) => void;
  onDisconnect: (kind: DeviceKind) => void;
  onReconnect: (kind: DeviceKind) => void;
  onForget: (kind: DeviceKind, id: string) => void;
  trail: ReactNode;
}

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const short = (r: ProtoDeviceRow) =>
  r.status.connected
    ? "Connected"
    : r.tone === "busy"
      ? "Searching"
      : "Not paired";

function deviceState(r: ProtoDeviceRow, d: KnownDevice): [Tone, string] {
  if (r.status.needsFreshPair.some((x) => x.id === d.id))
    return ["idle", "Needs a fresh pair"];
  if (r.paused.some((x) => x.id === d.id)) return ["idle", "Disconnected"];
  if (r.connectedName === d.name) return ["ok", "Connected"];
  return ["busy", "Looking for it"];
}

function Top({ p, children }: { p: ProtoDevicesProps; children?: ReactNode }) {
  return (
    <>
      <header className="pvd-top">
        {p.onBack ? (
          <Button onClick={p.onBack}>
            <Icon name="back" /> Back
          </Button>
        ) : null}
        <h2>Devices</h2>
        {children}
      </header>
      {p.supported ? null : (
        <p role="alert" className="pvd-alert">
          {p.unsupportedMessage}
        </p>
      )}
      {p.adapterDown ? (
        <div role="alert" className="pvd-alert">
          <strong>{ADAPTER_MESSAGE}</strong>
          <ol>
            {ADAPTER_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}

function Notes({ r }: { r: ProtoDeviceRow }) {
  return (
    <>
      {r.help ? (
        <p className="pvd-note">
          {r.help.hint}
          {r.help.nudge ? <> {r.help.nudge}</> : null}
        </p>
      ) : null}
      {r.status.needsFreshPair.length > 0 ? (
        <p className="pvd-note">
          Needs a fresh pair:{" "}
          {r.status.needsFreshPair.map((d) => d.name).join(", ")}. The browser
          no longer permits it.
        </p>
      ) : null}
      {r.paused.length > 0 ? (
        <p className="pvd-note">
          Disconnected: {r.paused.map((d) => d.name).join(", ")}. It is not
          reconnected until you ask.
        </p>
      ) : null}
      {r.error ? <p role="alert">{r.error}</p> : null}
    </>
  );
}

function Actions({
  p,
  r,
  primary,
  compact,
  forget = true,
}: {
  p: ProtoDevicesProps;
  r: ProtoDeviceRow;
  primary?: boolean;
  compact?: boolean;
  forget?: boolean;
}) {
  return (
    <div className="pvd-actions">
      <Button
        compact={compact ?? false}
        variant={primary ? "primary" : "secondary"}
        disabled={!p.supported || p.pairing !== null}
        onClick={() => p.onPair(r.kind)}
      >
        {r.status.connected
          ? "Pair a different one"
          : p.pairing === r.kind
            ? "Pairing…"
            : "Pair"}
      </Button>
      {r.status.connected ? (
        <Button
          compact={compact ?? false}
          onClick={() => p.onDisconnect(r.kind)}
        >
          Disconnect
        </Button>
      ) : null}
      {r.paused.length > 0 ? (
        <Button
          compact={compact ?? false}
          onClick={() => p.onReconnect(r.kind)}
        >
          Reconnect
        </Button>
      ) : null}
      {forget
        ? r.known.map((d) => (
            <Button
              key={d.id}
              compact={compact ?? false}
              onClick={() => p.onForget(r.kind, d.id)}
            >
              Forget {d.name}
            </Button>
          ))
        : null}
    </div>
  );
}

function Cockpit(p: ProtoDevicesProps) {
  const [open, setOpen] = useState<DeviceKind | null>(null);
  const hero = p.rows[0];
  const rest = p.rows.slice(1);
  const opened = rest.find((r) => r.kind === open);
  if (!hero) return null;
  return (
    <section className="pvd pvd-cockpit" aria-label="Devices">
      <Top p={p} />
      <article className="pvd-hero" data-tone={hero.tone}>
        <div>
          <span className="pvd-eyebrow">{hero.label}</span>
          <h1>{short(hero)}</h1>
          <p className="pvd-hero__name">{hero.connectedName ?? hero.desc}</p>
          <Notes r={hero} />
          <Actions p={p} r={hero} primary />
        </div>
        <div className="pvd-hero__count">
          <b>
            {p.pairedCount}
            <small>/{p.rows.length}</small>
          </b>
          <span>paired</span>
        </div>
      </article>
      <div className="pvd-strip">
        {rest.map((r) => (
          <button
            type="button"
            key={r.kind}
            className="pvd-tile"
            data-tone={r.tone}
            aria-expanded={open === r.kind}
            onClick={() => setOpen(open === r.kind ? null : r.kind)}
          >
            <span className="pvd-eyebrow">{r.label}</span>
            <strong>{short(r)}</strong>
            <span>{r.connectedName ?? r.desc}</span>
          </button>
        ))}
      </div>
      {opened ? (
        <div className="pvd-drawer">
          <Notes r={opened} />
          <Actions p={p} r={opened} />
        </div>
      ) : null}
      {p.trail}
    </section>
  );
}

function Log(p: ProtoDevicesProps) {
  return (
    <section className="pvd pvd-log" aria-label="Devices">
      <Top p={p} />
      <p className="pvd-sentence">
        {p.pairedCount} of {p.rows.length} paired. Pair your turbo first, then
        add sensors.
      </p>
      <table className="pvd-table">
        <thead>
          <tr>
            <th>Device</th>
            <th>Kind</th>
            <th>Status</th>
            <th>Last used</th>
            <th>Action</th>
          </tr>
        </thead>
        {p.rows.map((r) => (
          <tbody key={r.kind}>
            {r.known.length === 0 ? (
              <tr>
                <td className="pvd-none">none remembered</td>
                <td>{r.label}</td>
                <td>{r.status.state}</td>
                <td>–</td>
                <td />
              </tr>
            ) : (
              r.known.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.name}</strong>
                  </td>
                  <td>{r.label}</td>
                  <td>{deviceState(r, d)[1]}</td>
                  <td>{when(d.lastUsed)}</td>
                  <td>
                    <button
                      type="button"
                      className="pvd-link"
                      onClick={() => p.onForget(r.kind, d.id)}
                    >
                      Forget
                    </button>
                  </td>
                </tr>
              ))
            )}
            <tr className="pvd-foot">
              <td colSpan={5}>
                <Notes r={r} />
                <Actions p={p} r={r} compact forget={false} />
              </td>
            </tr>
          </tbody>
        ))}
      </table>
      <h3>Before you pair</h3>
      <ol className="pvd-steps">
        {p.steps.map(([title, text]) => (
          <li key={title}>
            <b>{title}.</b> {text}
          </li>
        ))}
      </ol>
      {p.trail}
    </section>
  );
}

function Board(p: ProtoDevicesProps) {
  return (
    <section className="pvd pvd-board" aria-label="Devices">
      <Top p={p}>
        <StatusPill tone={p.pairedCount > 0 ? "ok" : "idle"}>
          {p.pairedCount} of {p.rows.length} paired
        </StatusPill>
      </Top>
      <div className="pvd-cols">
        {p.rows.map((r) => (
          <section key={r.kind} className="pvd-col" data-tone={r.tone}>
            <h3>
              <Icon name={r.icon} /> {r.label}
            </h3>
            <span className="pvd-col__state">{short(r)}</span>
            {r.known.length === 0 ? (
              <p className="pvd-none">No devices remembered.</p>
            ) : null}
            {r.known.map((d) => {
              const [tone, text] = deviceState(r, d);
              return (
                <div key={d.id} className="pvd-mini" data-tone={tone}>
                  <strong>{d.name}</strong>
                  <span>{text}</span>
                  <span>Last used {when(d.lastUsed)}</span>
                  <Button compact onClick={() => p.onForget(r.kind, d.id)}>
                    Forget
                  </Button>
                </div>
              );
            })}
            <Notes r={r} />
            <Actions
              p={p}
              r={r}
              primary={r.kind === p.firstToPair}
              forget={false}
            />
          </section>
        ))}
      </div>
      {p.trail}
    </section>
  );
}

function Split(p: ProtoDevicesProps) {
  const [picked, setPicked] = useState<DeviceKind | null>(null);
  const sel = p.rows.find((r) => r.kind === picked) ?? p.rows[0];
  return (
    <section className="pvd pvd-split" aria-label="Devices">
      <aside className="pvd-split__list">
        <Top p={p} />
        <ul>
          {p.rows.map((r) => (
            <li key={r.kind}>
              <button
                type="button"
                data-tone={r.tone}
                aria-current={r.kind === sel?.kind ? "true" : undefined}
                onClick={() => setPicked(r.kind)}
              >
                <i />
                <span>
                  <strong>{r.label}</strong>
                  <small>{r.status.state}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {sel ? (
        <article className="pvd-split__detail">
          <span className="pvd-eyebrow">{sel.label}</span>
          <h1>{sel.connectedName ?? short(sel)}</h1>
          <p className="pvd-note">{sel.desc}</p>
          <StatusPill tone={sel.tone}>{sel.status.state}</StatusPill>
          <Notes r={sel} />
          <Actions p={p} r={sel} primary forget={false} />
          <h3>Remembered devices</h3>
          {sel.known.length === 0 ? (
            <p className="pvd-none">None yet.</p>
          ) : (
            <ul className="pvd-known">
              {sel.known.map((d) => (
                <li key={d.id}>
                  <span>
                    <strong>{d.name}</strong>
                    <small>
                      {deviceState(sel, d)[1]} · last used {when(d.lastUsed)}
                    </small>
                  </span>
                  <Button compact onClick={() => p.onForget(sel.kind, d.id)}>
                    Forget
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {p.trail ? (
            <>
              <h3>Diagnostics</h3>
              {p.trail}
            </>
          ) : null}
        </article>
      ) : null}
    </section>
  );
}

export function PrototypeDevices({
  variant,
  ...p
}: ProtoDevicesProps & { variant: Exclude<Key, "current"> }) {
  if (variant === "night") return <Cockpit {...p} />;
  if (variant === "paper") return <Log {...p} />;
  if (variant === "velodrome") return <Board {...p} />;
  return <Split {...p} />;
}
