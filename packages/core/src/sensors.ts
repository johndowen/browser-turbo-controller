/**
 * Adapters for the optional devices on the device port: a Bluetooth heart-rate
 * strap (Heart Rate Service) and a power meter (Cycling Power Service). Both are
 * notification-only; they run over a small DOM-free link so recorded byte
 * fixtures can test them. The web package supplies a link over Web Bluetooth.
 */
import type { Device, Reading } from "./device.js";

export interface SensorLink {
  readonly name: string;
  /** Starts notifications; each notification is passed to the listener. */
  subscribe(listener: (data: Uint8Array) => void): Promise<void>;
  onDisconnect(listener: () => void): void;
  /** Tries to re-establish the connection; resolves false (or rejects) if the device is not there. */
  reconnect(): Promise<boolean>;
  /** Drops the connection on purpose, without trying to reconnect. */
  disconnect(): void;
}

export const HEART_RATE_SERVICE = 0x180d;
export const HEART_RATE_MEASUREMENT = 0x2a37;
export const CYCLING_POWER_SERVICE = 0x1818;
export const CYCLING_POWER_MEASUREMENT = 0x2a63;

/** Decodes a Heart Rate Measurement; null if malformed. A zero reading means no contact, so it is not a reading. */
export function parseHeartRateMeasurement(data: Uint8Array): Reading | null {
  if (data.length < 2) return null;
  const sixteenBit = ((data[0] ?? 0) & 0x01) !== 0;
  if (sixteenBit && data.length < 3) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const bpm = sixteenBit ? view.getUint16(1, true) : view.getUint8(1);
  return { power: null, cadence: null, heartRate: bpm > 0 ? bpm : null };
}

/** Decodes a Cycling Power Measurement (instantaneous power follows the 16-bit flags); null if malformed. */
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
  /** Waits between reconnect attempts (core has no timers; the web shell passes one). */
  wait: (ms: number) => Promise<void>;
  retryDelayMs?: number;
  maxReconnectAttempts?: number;
}

export interface Sensor extends Device {
  /** Disconnects on purpose and stops trying to reconnect. */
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
    for (let attempt = 0; attempt < maxAttempts && !closed; attempt++) {
      try {
        if (await link.reconnect()) {
          await listen();
          if (!closed) setConnected(true);
          return;
        }
      } catch {
        // Not there yet; try again.
      }
      await options.wait(retryDelayMs);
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
