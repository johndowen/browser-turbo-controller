import type {
  BluetoothLog,
  DeviceKind,
  Devices,
  KnownDevice,
} from "@turbo/core";
import { useEffect, useReducer, useState } from "react";
import { BluetoothTrail } from "./BluetoothTrail.js";
import { btLog, TRAIL_ENABLED } from "./btLog.js";
import { Button, Card, PageHeader, StatusPill } from "./components.js";
import {
  ADAPTER_MESSAGE,
  ADAPTER_STEPS,
  KIND_LABELS,
  kindStatus,
} from "./devicesModel.js";
import { Icon, type IconName } from "./icons.js";
import { PrototypeDevices } from "./PrototypeDevicesVariants.js";
import { useProtoVariant } from "./PrototypeVariantSwitcher.js";
import { bluetoothSupported, bluetoothUnsupported } from "./webBluetooth.js";
import "./devices.css";

const KINDS: readonly DeviceKind[] = ["turbo", "strap", "meter"];
const DESCRIPTIONS: Record<DeviceKind, string> = {
  turbo: "Control resistance and follow your workout targets.",
  strap: "See your heart rate throughout every session.",
  meter: "Bring power readings into your training.",
};
const STEPS: readonly (readonly [string, string])[] = [
  ["Wake up your devices", "Pedal your trainer or activate your sensor."],
  ["Keep equipment nearby", "Stay close to the device you want to pair."],
  [
    "Use one connection",
    "Disconnect from other training apps if pairing fails.",
  ],
];
function stateTone(status: {
  connected: boolean;
  state: string;
}): "ok" | "busy" | "idle" {
  if (status.connected) return "ok";
  return status.state === "Looking for it" ? "busy" : "idle";
}
const ICONS: Record<DeviceKind, IconName> = {
  turbo: "turbo",
  strap: "heart",
  meter: "powerMeter",
};

export function DevicesScreen({
  devices,
  known,
  onBack,
  trail = btLog,
}: {
  devices: Devices;
  known: (kind: DeviceKind) => readonly KnownDevice[];
  onBack?: () => void;
  trail?: BluetoothLog | null;
}) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [pairing, setPairing] = useState<DeviceKind | null>(null);
  const [errors, setErrors] = useState<Partial<Record<DeviceKind, string>>>({});
  useEffect(() => devices.subscribe(refresh), [devices]);
  useEffect(() => {
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
  }, []);
  const supported = bluetoothSupported();
  const protoVariant = useProtoVariant();

  const setError = (kind: DeviceKind, message: string | null) =>
    setErrors((all) => {
      const { [kind]: _dropped, ...rest } = all;
      return message === null ? rest : { ...rest, [kind]: message };
    });

  const pair = async (kind: DeviceKind) => {
    setPairing(kind);
    setError(kind, null);
    try {
      const result = await devices.pair(kind);
      if (!result.ok) setError(kind, result.message);
    } finally {
      setPairing(null);
    }
  };

  const statuses = KINDS.map((kind) =>
    kindStatus(kind, {
      devices,
      known,
      needsFreshPair: devices.needsFreshPair,
    }),
  );
  const pairedCount = statuses.filter((s) => s.connected).length;
  const firstToPair = statuses.find((s) => !s.connected)?.kind;

  if (protoVariant !== "current") {
    return (
      <PrototypeDevices
        variant={protoVariant}
        rows={statuses.map((status) => ({
          kind: status.kind,
          label: KIND_LABELS[status.kind],
          icon: ICONS[status.kind],
          desc: DESCRIPTIONS[status.kind],
          status,
          tone: stateTone(status),
          connectedName: status.connected
            ? (devices[status.kind]?.name ?? null)
            : null,
          error: errors[status.kind] ?? null,
          paused: devices.paused(status.kind),
          help: devices.help(status.kind),
          known: known(status.kind),
        }))}
        pairedCount={pairedCount}
        firstToPair={firstToPair ?? null}
        pairing={pairing}
        supported={supported}
        unsupportedMessage={bluetoothUnsupported}
        adapterDown={supported && devices.adapterUnavailable()}
        steps={STEPS}
        onBack={onBack}
        onPair={(kind) => void pair(kind)}
        onDisconnect={(kind) => {
          devices.disconnect(kind);
          refresh();
        }}
        onReconnect={(kind) => {
          devices.reconnect(kind);
          refresh();
        }}
        onForget={(kind, id) => {
          devices.forget(kind, id);
          refresh();
        }}
        trail={TRAIL_ENABLED && trail ? <BluetoothTrail log={trail} /> : null}
      />
    );
  }

  return (
    <section className="devices" aria-label="Devices">
      <PageHeader
        title="Devices"
        tagline="Connect your equipment and get ready to ride."
        leading={
          onBack ? (
            <Button onClick={onBack}>
              <Icon name="back" />
              Back
            </Button>
          ) : null
        }
        trailing={
          <StatusPill tone={pairedCount > 0 ? "ok" : "idle"}>
            {pairedCount} of {KINDS.length} paired
          </StatusPill>
        }
      />
      {supported ? null : (
        <p role="alert" className="devices__unsupported">
          {bluetoothUnsupported}
        </p>
      )}
      {supported && devices.adapterUnavailable() ? (
        <Card className="devices__adapter">
          <p role="alert" className="devices__state">
            {ADAPTER_MESSAGE}
          </p>
          <p>Searching is paused and starts again by itself when it returns.</p>
          <ol>
            {ADAPTER_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Card>
      ) : (
        <>
          <div className="devices__intro">
            <h3>Your equipment</h3>
            <p>Pair a device to bring your workout to life.</p>
          </div>
          <ul className="devices__list">
            {statuses.map((status) => {
              const kind = status.kind;
              const error = errors[kind];
              const paused = devices.paused(kind);
              const help = devices.help(kind);
              return (
                <li key={kind} className="devices__item">
                  <Card className="devices__kind">
                    <span className="devices__tile">
                      <Icon name={ICONS[kind]} />
                    </span>
                    <div className="devices__body">
                      <h3>{KIND_LABELS[kind]}</h3>
                      <p className="devices__desc">{DESCRIPTIONS[kind]}</p>
                      <StatusPill
                        className="devices__state"
                        tone={stateTone(status)}
                      >
                        {status.state}
                      </StatusPill>
                      {help ? (
                        <p className="devices__help">
                          {help.hint}
                          {help.nudge ? <> {help.nudge}</> : null}
                        </p>
                      ) : null}
                      {status.needsFreshPair.length > 0 ? (
                        <p>
                          Needs a fresh pair:{" "}
                          {status.needsFreshPair.map((d) => d.name).join(", ")}.
                          The browser no longer permits it.
                        </p>
                      ) : null}
                      {error ? <p role="alert">{error}</p> : null}
                      {paused.length > 0 ? (
                        <p>
                          Disconnected: {paused.map((d) => d.name).join(", ")}.
                          It is not reconnected until you ask.
                        </p>
                      ) : null}
                    </div>
                    <div className="devices__actions">
                      <Button
                        variant={kind === firstToPair ? "primary" : "secondary"}
                        disabled={!supported || pairing !== null}
                        onClick={() => void pair(kind)}
                      >
                        {status.connected
                          ? "Pair a different one"
                          : pairing === kind
                            ? "Pairing…"
                            : "Pair"}
                      </Button>
                      {status.connected ? (
                        <Button
                          onClick={() => {
                            devices.disconnect(kind);
                            refresh();
                          }}
                        >
                          Disconnect
                        </Button>
                      ) : null}
                      {paused.length > 0 ? (
                        <Button
                          onClick={() => {
                            devices.reconnect(kind);
                            refresh();
                          }}
                        >
                          Reconnect
                        </Button>
                      ) : null}
                      {known(kind).map((device) => (
                        <Button
                          key={device.id}
                          onClick={() => {
                            devices.forget(kind, device.id);
                            refresh();
                          }}
                        >
                          Forget {device.name}
                        </Button>
                      ))}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Card
            as="section"
            className="devices__guide"
            aria-labelledby="devices-guide"
          >
            <div className="devices__guide-head">
              <span className="devices__tile">
                <Icon name="bluetooth" />
              </span>
              <div>
                <h3 id="devices-guide">Before you pair</h3>
                <p>A few quick checks for a smooth connection.</p>
              </div>
            </div>
            <ol className="devices__steps">
              {STEPS.map(([title, text]) => (
                <li key={title}>
                  <b>{title}</b>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
      {TRAIL_ENABLED && trail ? <BluetoothTrail log={trail} /> : null}
      <p className="devices__closing">
        Pair your turbo first, then add sensors to complete your setup.
      </p>
    </section>
  );
}
