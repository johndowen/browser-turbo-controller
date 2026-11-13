import type { Device, Turbo } from "./device.js";

export type DeviceKind = "turbo" | "strap" | "meter";

export type DeviceState = "none" | "connected" | "dropped";

export interface ConnectedDevices {
  readonly turbo: Turbo | null;
  readonly strap: Device | null;
  readonly meter: Device | null;
  pairTurbo(turbo: Turbo): void;
  pairSensor(kind: "strap" | "meter", sensor: Device): void;
  unpair(kind: DeviceKind): void;
  state(kind: DeviceKind): DeviceState;
  connectedKinds(): DeviceKind[];
  subscribe(listener: () => void): () => void;
}

export function connectedDevices(): ConnectedDevices {
  let turbo: Turbo | null = null;
  const sensors: Record<"strap" | "meter", Device | null> = {
    strap: null,
    meter: null,
  };
  const held = (kind: DeviceKind): Device | null =>
    kind === "turbo" ? turbo : sensors[kind];
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of [...listeners]) listener();
  };
  const state = (kind: DeviceKind): DeviceState => {
    const device = held(kind);
    if (device === null) return "none";
    return device.connected ? "connected" : "dropped";
  };
  return {
    get turbo() {
      return turbo;
    },
    get strap() {
      return sensors.strap;
    },
    get meter() {
      return sensors.meter;
    },
    pairTurbo(next) {
      turbo = next;
      changed();
    },
    pairSensor(kind, sensor) {
      sensors[kind] = sensor;
      changed();
    },
    unpair(kind) {
      if (kind === "turbo") turbo = null;
      else sensors[kind] = null;
      changed();
    },
    state,
    connectedKinds: () =>
      (["turbo", "strap", "meter"] as const).filter(
        (k) => state(k) === "connected",
      ),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
