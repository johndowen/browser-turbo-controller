import type { ConnectedDevices, DeviceKind, KnownDevice } from "@turbo/core";

export const KIND_LABELS: Record<DeviceKind, string> = {
  turbo: "Turbo",
  strap: "Heart-rate strap",
  meter: "Power meter",
};

export interface KindStatus {
  readonly kind: DeviceKind;
  readonly label: string;
  /** Plain text for the state: connected with its name, looking for it, or not set up. */
  readonly state: string;
  readonly connected: boolean;
  /** Known devices the browser no longer permits: the Rider must pair them afresh. */
  readonly needsFreshPair: readonly KnownDevice[];
}

/** What the Devices tab shows for one kind. */
export function kindStatus(
  kind: DeviceKind,
  ports: {
    devices: ConnectedDevices;
    known: (kind: DeviceKind) => readonly KnownDevice[];
    needsFreshPair: (kind: DeviceKind) => readonly KnownDevice[];
  },
): KindStatus {
  const { devices } = ports;
  const device = kind === "turbo" ? devices.turbo : devices[kind];
  const stale = ports.needsFreshPair(kind);
  const base = {
    kind,
    label: KIND_LABELS[kind],
    needsFreshPair: stale,
  };
  if (device && devices.state(kind) === "connected")
    return { ...base, state: `Connected: ${device.name}`, connected: true };
  const looking = ports.known(kind).length > stale.length;
  return {
    ...base,
    state: looking ? "Looking for it" : "Not set up",
    connected: false,
  };
}
