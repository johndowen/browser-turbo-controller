import type { Device, Reading } from "./device.js";

export interface SensorLink {
  readonly name: string;
  subscribe(listener: (data: Uint8Array) => void): Promise<void>;
  onDisconnect(listener: () => void): void;
  reconnect(): Promise<boolean>;
  disconnect(): void;
}

export const HEART_RATE_SERVICE = 0x180d;
export const HEART_RATE_MEASUREMENT = 0x2a37;
export const CYCLING_POWER_SERVICE = 0x1818;
export const CYCLING_POWER_MEASUREMENT = 0x2a63;

export function parseHeartRateMeasurement(data: Uint8Array): Reading | null {
  if (data.length < 2) return null;
  const sixteenBit = ((data[0] ?? 0) & 0x01) !== 0;
  if (sixteenBit && data.length < 3) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const bpm = sixteenBit ? view.getUint16(1, true) : view.getUint8(1);
  return { power: null, cadence: null, heartRate: bpm > 0 ? bpm : null };
}

export function parseCyclingPowerMeasurement(data: Uint8Array): Reading | null {
  if (data.length < 4) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    power: Math.max(0, view.getInt16(2, true)),
    cadence: null,
    heartRate: null,
  };
}

export interface SensorOptions {
  wait: (ms: number) => Promise<void>;
  retryDelayMs?: number;
  maxReconnectAttempts?: number;
}

export interface Sensor extends Device {
  close(): void;
}

const NOTHING: Reading = { power: null, cadence: null, heartRate: null };

async function connectSensor(
  link: SensorLink,
  parse: (data: Uint8Array) => Reading | null,
  options: SensorOptions,
): Promise<Sensor> {
  const retryDelayMs = options.retryDelayMs ?? 2000;
  const maxAttempts = options.maxReconnectAttempts ?? 30;
  const listeners = new Set<(connected: boolean) => void>();
  let connected = true;
  let closed = false;
  const retryListeners = new Set<(retrying: boolean) => void>();
  let retrying = false;
  let wake: (() => void) | null = null;
  const setRetrying = (value: boolean) => {
    if (retrying === value) return;
    retrying = value;
    for (const listener of [...retryListeners]) listener(value);
  };
  const pause = (waitFn: (ms: number) => Promise<void>, ms: number) =>
    Promise.race([
      waitFn(ms),
      new Promise<void>((resolve) => {
        wake = resolve;
      }),
    ]);
  let latest: Reading | null = null;

  const setConnected = (value: boolean) => {
    if (connected === value) return;
    connected = value;
    if (!value) latest = null;
    for (const listener of [...listeners]) listener(value);
  };

  const listen = () =>
    link.subscribe((data) => {
      const reading = parse(data);
      if (reading && connected) latest = reading;
    });

  const reconnect = async () => {
    setRetrying(true);
    try {
      for (let attempt = 0; attempt < maxAttempts && !closed; attempt++) {
        try {
          if (await link.reconnect()) {
            await listen();
            if (!closed) setConnected(true);
            return;
          }
        } catch {}
        await pause(options.wait, retryDelayMs);
      }
    } finally {
      setRetrying(false);
    }
  };

  link.onDisconnect(() => {
    if (closed) return;
    setConnected(false);
    void reconnect();
  });
  await listen();

  return {
    name: link.name,
    get connected() {
      return connected;
    },
    get retrying() {
      return retrying;
    },
    onRetryingChange(listener: (retrying: boolean) => void) {
      retryListeners.add(listener);
      return () => retryListeners.delete(listener);
    },
    retryNow() {
      wake?.();
    },
    reading: () => (connected && latest) || NOTHING,
    onConnectionChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      closed = true;
      link.disconnect();
      setConnected(false);
    },
  };
}

export const connectHeartRateStrap = (
  link: SensorLink,
  options: SensorOptions,
): Promise<Sensor> => connectSensor(link, parseHeartRateMeasurement, options);

export const connectPowerMeter = (
  link: SensorLink,
  options: SensorOptions,
): Promise<Sensor> =>
  connectSensor(link, parseCyclingPowerMeasurement, options);
