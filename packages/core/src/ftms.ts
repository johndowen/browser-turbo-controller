// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
import type { Reading, Turbo } from "./device.js";

export interface FtmsLink {
  readonly name: string;
  subscribeBikeData(listener: (data: Uint8Array) => void): Promise<void>;
  writeControlPoint(request: Uint8Array): Promise<Uint8Array>;
  onDisconnect(listener: () => void): void;
  reconnect(): Promise<boolean>;
  disconnect(): void;
}

export const FTMS_SERVICE = 0x1826;
export const INDOOR_BIKE_DATA = 0x2ad2;
export const CONTROL_POINT = 0x2ad9;

const OP_REQUEST_CONTROL = 0x00;
const OP_START = 0x07;
const OP_SET_TARGET_POWER = 0x05;
const OP_RESPONSE = 0x80;
const RESULT_SUCCESS = 0x01;
const RESULT_NOT_PERMITTED = 0x05;

export function parseIndoorBikeData(data: Uint8Array): Reading | null {
  if (data.length < 2) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const flags = view.getUint16(0, true);
  let at = 2;
  let power: number | null = null;
  let cadence: number | null = null;
  const fields: { present: boolean; size: number; read?: () => void }[] = [
    { present: (flags & 0x0001) === 0, size: 2 },
    { present: (flags & 0x0002) !== 0, size: 2 },
    {
      present: (flags & 0x0004) !== 0,
      size: 2,
      read: () => void (cadence = Math.round(view.getUint16(at, true) / 2)),
    },
    { present: (flags & 0x0008) !== 0, size: 2 },
    { present: (flags & 0x0010) !== 0, size: 3 },
    { present: (flags & 0x0020) !== 0, size: 2 },
    {
      present: (flags & 0x0040) !== 0,
      size: 2,
      read: () => void (power = view.getInt16(at, true)),
    },
  ];
  for (const field of fields) {
    if (!field.present) continue;
    if (at + field.size > data.length) return null;
    field.read?.();
    at += field.size;
  }
  return { power, cadence, heartRate: null };
}

export interface FtmsTurbo extends Turbo {
  close(): void;
}

export interface FtmsOptions {
  wait: (ms: number) => Promise<void>;
  retryDelayMs?: number;
  maxReconnectAttempts?: number;
  onError?: (message: string) => void;
}

function resultOf(response: Uint8Array, opcode: number): number | null {
  return response.length >= 3 &&
    response[0] === OP_RESPONSE &&
    response[1] === opcode
    ? (response[2] ?? null)
    : null;
}

export async function connectFtmsTurbo(
  link: FtmsLink,
  options: FtmsOptions,
): Promise<FtmsTurbo> {
  const { wait } = options;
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
  let queue: Promise<void> = Promise.resolve();

  const setConnected = (value: boolean) => {
    if (connected === value) return;
    connected = value;
    if (!value) latest = null;
    for (const listener of [...listeners]) listener(value);
  };

  const send = async (
    opcode: number,
    parameters: number[] = [],
  ): Promise<number | null> =>
    resultOf(
      await link.writeControlPoint(Uint8Array.from([opcode, ...parameters])),
      opcode,
    );

  const takeControl = async () => {
    if ((await send(OP_REQUEST_CONTROL)) !== RESULT_SUCCESS)
      throw new Error("The Turbo refused to be controlled.");
    if ((await send(OP_START)) !== RESULT_SUCCESS)
      throw new Error("The Turbo would not start.");
  };

  const listen = () =>
    link.subscribeBikeData((data) => {
      const reading = parseIndoorBikeData(data);
      if (reading && connected) latest = reading;
    });

  const reconnect = async () => {
    setRetrying(true);
    try {
      for (let attempt = 0; attempt < maxAttempts && !closed; attempt++) {
        try {
          if (await link.reconnect()) {
            await listen();
            await takeControl();
            if (!closed) setConnected(true);
            return;
          }
        } catch {}
        await pause(wait, retryDelayMs);
      }
    } finally {
      setRetrying(false);
    }
  };

  link.onDisconnect(() => {
    if (closed) return;
    setConnected(false);
    queue = Promise.resolve();
    void reconnect();
  });

  await listen();
  await takeControl();

  const sendTarget = async (watts: number) => {
    const bytes = [watts & 0xff, (watts >> 8) & 0xff];
    let result = await send(OP_SET_TARGET_POWER, bytes);
    if (result === RESULT_NOT_PERMITTED) {
      await takeControl();
      result = await send(OP_SET_TARGET_POWER, bytes);
    }
    if (result !== RESULT_SUCCESS)
      options.onError?.(`The Turbo did not accept a target of ${watts} W.`);
  };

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
    reading: () =>
      (connected && latest) || { power: null, cadence: null, heartRate: null },
    onConnectionChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setTargetPower(watts) {
      if (!connected) return;
      const target = Math.min(32767, Math.max(0, Math.round(watts)));
      queue = queue
        .then(() => sendTarget(target))
        .catch((e: unknown) =>
          options.onError?.(
            e instanceof Error ? e.message : "Could not reach the Turbo.",
          ),
        );
    },
    close() {
      closed = true;
      link.disconnect();
      setConnected(false);
    },
  };
}
