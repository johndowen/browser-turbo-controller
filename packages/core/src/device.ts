/**
 * The device port: one interface for every Bluetooth device a Ride uses (the
 * Turbo, a heart-rate strap, later a power meter). The Ride reads the latest
 * values once a second and hears about disconnects and returns; only the Turbo
 * takes commands. Adapters: the simulated devices here, and later Web Bluetooth.
 */

/** The latest values a device has reported; null for anything it does not measure. */
export interface Reading {
  readonly power: number | null;
  readonly cadence: number | null;
  readonly heartRate: number | null;
}

export interface Device {
  readonly name: string;
  readonly connected: boolean;
  reading(): Reading;
  /** Called with the new state whenever the device disconnects or returns. Returns an unsubscribe. */
  onConnectionChange(listener: (connected: boolean) => void): () => void;
}

/** A Device whose resistance can be set. */
export interface Turbo extends Device {
  setTargetPower(watts: number): void;
}

const NOTHING: Reading = { power: null, cadence: null, heartRate: null };

class Connection {
  connected = true;
  private readonly listeners = new Set<(connected: boolean) => void>();

  subscribe(listener: (connected: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(connected: boolean): void {
    if (this.connected === connected) return;
    this.connected = connected;
    for (const listener of [...this.listeners]) listener(connected);
  }
}

/**
 * A Turbo with a simulated Rider on it, for development and tests. While the
 * Rider pedals, power follows the commanded target with optional noise (or a
 * fixed power set by the test); otherwise power is zero.
 */
export interface SimulatedTurbo extends Turbo {
  /** Every target power command received while connected, in order. */
  readonly commands: readonly number[];
  readonly pedalling: boolean;
  setPedalling(pedalling: boolean): void;
  /** Random power noise as a fraction of the target, e.g. 0.05 for +/-5%. */
  setNoise(fraction: number): void;
  /** Fixes the power the Rider produces, or null to follow the target. */
  setPower(watts: number | null): void;
  drop(): void;
  reconnect(): void;
}

export function simulatedTurbo(
  options: { random?: () => number; cadence?: number } = {},
): SimulatedTurbo {
  const random = options.random ?? Math.random;
  const cadence = options.cadence ?? 90;
  const connection = new Connection();
  const commands: number[] = [];
  let pedalling = false;
  let noise = 0;
  let fixed: number | null = null;

  return {
    name: "Simulated Turbo",
    get connected() {
      return connection.connected;
    },
    get commands() {
      return commands;
    },
    get pedalling() {
      return pedalling;
    },
    reading() {
      if (!connection.connected) return NOTHING;
      if (!pedalling) return { power: 0, cadence: 0, heartRate: null };
      const target = commands[commands.length - 1] ?? 0;
      const power =
        fixed ??
        Math.max(0, Math.round(target * (1 + noise * (random() * 2 - 1))));
      return { power, cadence, heartRate: null };
    },
    onConnectionChange: (listener) => connection.subscribe(listener),
    setTargetPower(watts) {
      if (connection.connected) commands.push(watts);
    },
    setPedalling(value) {
      pedalling = value;
    },
    setNoise(fraction) {
      noise = Math.max(0, fraction);
    },
    setPower(watts) {
      fixed = watts;
    },
    drop: () => connection.set(false),
    reconnect: () => connection.set(true),
  };
}

export interface SimulatedHeartRateStrap extends Device {
  setHeartRate(bpm: number): void;
  drop(): void;
  reconnect(): void;
}

export function simulatedHeartRateStrap(bpm = 120): SimulatedHeartRateStrap {
  const connection = new Connection();
  let heartRate = bpm;
  return {
    name: "Simulated heart-rate strap",
    get connected() {
      return connection.connected;
    },
    reading: () =>
      connection.connected
        ? { power: null, cadence: null, heartRate }
        : NOTHING,
    onConnectionChange: (listener) => connection.subscribe(listener),
    setHeartRate(value) {
      heartRate = value;
    },
    drop: () => connection.set(false),
    reconnect: () => connection.set(true),
  };
}

export interface SimulatedPowerMeter extends Device {
  setPower(watts: number): void;
  drop(): void;
  reconnect(): void;
}

export function simulatedPowerMeter(watts = 0): SimulatedPowerMeter {
  const connection = new Connection();
  let power = watts;
  return {
    name: "Simulated power meter",
    get connected() {
      return connection.connected;
    },
    reading: () =>
      connection.connected
        ? { power, cadence: null, heartRate: null }
        : NOTHING,
    onConnectionChange: (listener) => connection.subscribe(listener),
    setPower(value) {
      power = value;
    },
    drop: () => connection.set(false),
    reconnect: () => connection.set(true),
  };
}
