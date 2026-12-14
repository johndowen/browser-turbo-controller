import type { Device, Turbo } from "./device.js";

export type DeviceKind = "turbo" | "strap" | "meter";

export type DeviceState = "none" | "connected" | "dropped";

type LinkState = "none" | "connected" | "retrying" | "lost";

export interface ConnectedDevices {
  device(kind: "turbo"): Turbo;
  device(kind: "strap" | "meter"): Device;
  device(kind: DeviceKind): Device;
  link(kind: DeviceKind): LinkState;
  retryNow(kind: DeviceKind): boolean;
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
  const emitters = new Map<DeviceKind, (connected: boolean) => void>();
  const isTurbo = (d: Device): d is Turbo => "setTargetPower" in d;
  const handles = new Map<DeviceKind, Turbo>();
  const unhook = new Map<DeviceKind, () => void>();
  const handleFor = (kind: DeviceKind): Turbo => {
    const existing = handles.get(kind);
    if (existing) return existing;
    const connListeners = new Set<(connected: boolean) => void>();
    emitters.set(kind, (c) => {
      for (const l of [...connListeners]) l(c);
    });
    const handle: Turbo = {
      get name() {
        return held(kind)?.name ?? "";
      },
      get connected() {
        return held(kind)?.connected ?? false;
      },
      reading: () =>
        held(kind)?.reading() ?? {
          power: null,
          cadence: null,
          heartRate: null,
        },
      onConnectionChange(listener) {
        connListeners.add(listener);
        return () => connListeners.delete(listener);
      },
      setTargetPower(watts) {
        const current = held(kind);
        if (current && isTurbo(current)) current.setTargetPower(watts);
      },
    };
    handles.set(kind, handle);
    return handle;
  };
  const emit = (kind: DeviceKind, c: boolean) => {
    handleFor(kind);
    emitters.get(kind)?.(c);
  };
  const adopt = (kind: DeviceKind, next: Device | null) => {
    const before = held(kind);
    unhook.get(kind)?.();
    unhook.delete(kind);
    if (before && before !== next) {
      try {
        before.close?.();
      } catch {}
    }
    if (next) {
      const stops = [
        next.onConnectionChange?.((c) => {
          emit(kind, c);
          changed();
        }),
        next.onRetryingChange?.(() => changed()),
      ];
      unhook.set(kind, () => {
        for (const stop of stops) stop?.();
      });
    }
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
    device(kind: DeviceKind) {
      return handleFor(kind);
    },
    link(kind) {
      const device = held(kind);
      if (device === null) return "none";
      if (device.connected) return "connected";
      return device.retrying ? "retrying" : "lost";
    },
    retryNow(kind) {
      const device = held(kind);
      if (!device || device.connected || !device.retrying) return false;
      device.retryNow?.();
      return true;
    },
    pairTurbo(next) {
      const was = turbo?.connected ?? false;
      adopt("turbo", next);
      turbo = next;
      if (next.connected && !was) emit("turbo", true);
      changed();
    },
    pairSensor(kind, sensor) {
      const was = sensors[kind]?.connected ?? false;
      adopt(kind, sensor);
      sensors[kind] = sensor;
      if (sensor.connected && !was) emit(kind, true);
      changed();
    },
    unpair(kind) {
      adopt(kind, null);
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
