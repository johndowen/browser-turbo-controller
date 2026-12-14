export interface Reading {
  readonly power: number | null;
  readonly cadence: number | null;
  readonly heartRate: number | null;
}

export interface Device {
  readonly name: string;
  readonly connected: boolean;
  readonly retrying?: boolean;
  reading(): Reading;
  onConnectionChange(listener: (connected: boolean) => void): () => void;
}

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

export interface SimulatedTurbo extends Turbo {
  readonly commands: readonly number[];
  readonly pedalling: boolean;
  setPedalling(pedalling: boolean): void;
  setNoise(fraction: number): void;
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
    get retrying() {
      return !connection.connected;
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
    get retrying() {
      return !connection.connected;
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
    get retrying() {
      return !connection.connected;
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
