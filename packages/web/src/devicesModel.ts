import type { DeviceKind, Devices, KnownDevice } from "@turbo/core";

export const KIND_LABELS: Record<DeviceKind, string> = {
  turbo: "Turbo",
  strap: "Heart-rate strap",
  meter: "Power meter",
};

/** The one message that replaces the per-kind states when the computer's Bluetooth is not responding. */
export const ADAPTER_MESSAGE = "Your computer's Bluetooth isn't responding";
/** Plain steps for the Rider; a web page cannot repair the adapter. */
export const ADAPTER_STEPS: readonly string[] = [
  "Restart Bluetooth in Device Manager.",
  "Then do a full shut down with Shift held (hold Shift while you choose Shut down), and start the computer again.",
];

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
    devices: Devices;
    known: (kind: DeviceKind) => readonly KnownDevice[];
    needsFreshPair: (kind: DeviceKind) => readonly KnownDevice[];
  },
): KindStatus {
  const { devices } = ports;
  const device = devices[kind];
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
