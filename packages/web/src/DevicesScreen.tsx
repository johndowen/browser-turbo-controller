import type {
  BluetoothLog,
  ConnectedDevices,
  DeviceKind,
  DeviceSearch,
  KnownDevice,
} from "@turbo/core";
import { useEffect, useReducer, useState } from "react";
import { BluetoothTrail } from "./BluetoothTrail.js";
import { btLog, TRAIL_ENABLED } from "./btLog.js";
import { Button, Card } from "./components.js";
import { KIND_LABELS, kindStatus } from "./devicesModel.js";
import { Icon, type IconName } from "./icons.js";
import {
  bluetoothSupported,
  bluetoothUnsupported,
  pairHeartRateStrap,
  pairPowerMeter,
  pairTurbo,
} from "./webBluetooth.js";
import "./devices.css";

const KINDS: readonly DeviceKind[] = ["turbo", "strap", "meter"];
const ICONS: Record<DeviceKind, IconName> = {
  turbo: "turbo",
  strap: "heart",
  meter: "powerMeter",
};

/** The Devices tab: each kind's state, Pair, and the browser's real error for a failed pair. Native buttons, so keyboard and gamepad focus work. */
export function DevicesScreen({
  devices,
  search,
  known,
  runManual,
  onBack,
  trail = btLog,
}: {
  devices: ConnectedDevices;
  search: DeviceSearch;
  known: (kind: DeviceKind) => readonly KnownDevice[];
  runManual: <T>(pair: () => Promise<T>) => Promise<T>;
  /** Shown when Devices was opened from a Workout's pre-Ride screen. */
  onBack?: () => void;
  /** The Bluetooth log to show and add pairing results to; null shows none. Development and test builds only. */
  trail?: BluetoothLog | null;
}) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [pairing, setPairing] = useState<DeviceKind | null>(null);
  const [errors, setErrors] = useState<Partial<Record<DeviceKind, string>>>({});
  useEffect(() => devices.subscribe(refresh), [devices]);
  // The nudge appears with time alone, so look again now and then.
  useEffect(() => {
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
  }, []);
  const supported = bluetoothSupported();

  const setError = (kind: DeviceKind, message: string | null) =>
    setErrors((all) => {
      const { [kind]: _dropped, ...rest } = all;
      return message === null ? rest : { ...rest, [kind]: message };
    });

  const pair = async (kind: DeviceKind) => {
    setPairing(kind);
    setError(kind, null);
    trail?.record("pairing", "open", { kind });
    const failed = (message: string) => {
      trail?.record("pairing", "failed", { kind, message });
      setError(kind, message);
    };
    try {
      if (kind === "turbo") {
        const result = await runManual(() => pairTurbo(() => undefined, trail));
        if (!result.ok) return failed(result.message);
        devices.pairTurbo(result.turbo);
        search.remember(kind, { id: result.id, name: result.turbo.name });
        trail?.record("pairing", "connected", { kind, id: result.id });
        return;
      }
      const result = await runManual(() =>
        kind === "strap" ? pairHeartRateStrap(trail) : pairPowerMeter(trail),
      );
      if (!result.ok) return failed(result.message);
      devices.pairSensor(kind, result.sensor);
      search.remember(kind, { id: result.id, name: result.sensor.name });
      trail?.record("pairing", "connected", { kind, id: result.id });
    } finally {
      setPairing(null);
    }
  };

  return (
    <section className="devices" aria-labelledby="devices-title">
      {onBack ? (
        <Button onClick={onBack}>
          <Icon name="back" />
          Back
        </Button>
      ) : null}
      <h2 id="devices-title">Devices</h2>
      {supported ? null : (
        <p role="alert" className="devices__unsupported">
          {bluetoothUnsupported}
        </p>
      )}
      <ul className="devices__list">
        {KINDS.map((kind) => {
          const status = kindStatus(kind, {
            devices,
            known,
            needsFreshPair: search.needsFreshPair,
          });
          const error = errors[kind];
          const paused = search.paused(kind);
          const help = search.help(kind);
          return (
            <li key={kind} className="devices__item">
              <Card className="devices__kind">
                <h3>
                  <Icon name={ICONS[kind]} /> {KIND_LABELS[kind]}
                </h3>
                <p className="devices__state">{status.state}</p>
                {help ? (
                  <p className="devices__help">
                    {help.hint}
                    {help.nudge ? <> {help.nudge}</> : null}
                  </p>
                ) : null}
                {status.needsFreshPair.length > 0 ? (
                  <p>
                    Needs a fresh pair:{" "}
                    {status.needsFreshPair.map((d) => d.name).join(", ")}. The
                    browser no longer permits it.
                  </p>
                ) : null}
                {error ? <p role="alert">{error}</p> : null}
                {paused.length > 0 ? (
                  <p>
                    Disconnected: {paused.map((d) => d.name).join(", ")}. It is
                    not reconnected until you ask.
                  </p>
                ) : null}
                <Button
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
                      search.disconnect(kind);
                      refresh();
                    }}
                  >
                    Disconnect
                  </Button>
                ) : null}
                {paused.length > 0 ? (
                  <Button
                    onClick={() => {
                      search.reconnect(kind);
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
                      search.forget(kind, device.id);
                      refresh();
                    }}
                  >
                    Forget {device.name}
                  </Button>
                ))}
              </Card>
            </li>
          );
        })}
      </ul>
      {TRAIL_ENABLED && trail ? <BluetoothTrail log={trail} /> : null}
    </section>
  );
}
