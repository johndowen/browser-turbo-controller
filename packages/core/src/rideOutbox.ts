import { listRides } from "./analysis.js";
import type { OutboxDelete, OutboxStore } from "./dataEngine.js";
import { isOutdoorRideId } from "./outdoorStore.js";
import type { RecordsRideClient } from "./recordsRideAdapter.js";
import type { RideFileStore } from "./ridefile.js";
import type { RideUpload } from "./rideSync.js";

export const RIDE_SEND_QUEUE_KEY = "rides.sendQueue";
const REFUSED_KEY = "rides.refused";

export type SendResult = "saved" | "queued" | "refused" | "empty";

export interface RideOutboxOptions {
  readonly files: RideFileStore;
  readonly queue: OutboxStore;
  readonly client: Pick<RecordsRideClient, "upload">;
  readonly now?: () => number;
  readonly lock?: (run: () => Promise<number>) => Promise<number>;
}

export type QueueState =
  | { readonly kind: "waiting" }
  | { readonly kind: "refused"; readonly reason: string }
  | { readonly kind: "none" };

export interface RideOutbox {
  send(id: string): Promise<SendResult>;
  state(id: string): Promise<QueueState>;
  retry(id: string): Promise<SendResult>;
  drain(): Promise<number>;
  queue(id: string): Promise<void>;
}

export const createRideOutbox = (options: RideOutboxOptions): RideOutbox => {
  const now = options.now ?? (() => Date.now());
  const drop = async (id: string) => {
    const all = await options.queue.load(RIDE_SEND_QUEUE_KEY);
    if (all.some((e) => e.id === id))
      await options.queue.save(
        RIDE_SEND_QUEUE_KEY,
        all.filter((e) => e.id !== id),
      );
  };
  const fail = async (id: string) => {
    const all = await options.queue.load(RIDE_SEND_QUEUE_KEY);
    const previous = all.find((e) => e.id === id);
    const entry: OutboxDelete = {
      id,
      failures: (previous?.failures ?? 0) + 1,
      lastTriedAt: now(),
    };
    await options.queue.save(
      RIDE_SEND_QUEUE_KEY,
      previous ? all.map((e) => (e.id === id ? entry : e)) : [...all, entry],
    );
  };
  const refusalOf = (e: OutboxDelete): [string, unknown] | undefined => {
    try {
      const parsed: unknown = JSON.parse(e.id);
      return Array.isArray(parsed) ? [parsed[0], parsed[1]] : undefined;
    } catch {
      return undefined;
    }
  };
  const withoutRefusal = async (id: string) => {
    const all = await options.queue.load(REFUSED_KEY);
    return all.filter((e) => refusalOf(e)?.[0] !== id);
  };
  const refuse = async (id: string, reason: string, count: number) => {
    const kept = await withoutRefusal(id);
    await options.queue.save(REFUSED_KEY, [
      ...kept,
      { id: JSON.stringify([id, reason]), failures: count, lastTriedAt: 0 },
    ]);
  };
  const queue = async (id: string) => {
    const all = await options.queue.load(RIDE_SEND_QUEUE_KEY);
    if (all.some((e) => e.id === id)) return;
    await options.queue.save(RIDE_SEND_QUEUE_KEY, [
      ...all,
      { id, failures: 0, lastTriedAt: 0 },
    ]);
  };
  const attempt = async (id: string): Promise<SendResult> => {
    const lines = await options.files.read(id);
    const one: RideFileStore = {
      ...options.files,
      read: async () => lines,
      ids: async () => {
        await options.files.ids();
        return [id];
      },
    };
    const summary = lines.length > 0 ? (await listRides(one))[0] : undefined;
    if (!summary) {
      await drop(id);
      return "empty";
    }
    const ride: RideUpload = {
      id,
      startedAt: summary.startedAt,
      durationSeconds: summary.durationSeconds,
      load: summary.load,
      source: isOutdoorRideId(id) ? "fit" : "recorded",
      name: summary.name,
      summary: (({ id: _id, ...rest }) => rest)(summary),
      lines,
    };
    await queue(id);
    let answer: Awaited<ReturnType<RecordsRideClient["upload"]>>;
    try {
      answer = await options.client.upload(ride);
    } catch {
      await fail(id);
      return "queued";
    }
    if (typeof answer === "number") {
      await drop(id);
      return "saved";
    }
    if (answer && typeof answer === "object") {
      await drop(id);
      await refuse(id, answer.refused, lines.length);
      return "refused";
    }
    await fail(id);
    return "queued";
  };
  const open = new Set<string>();
  const send = async (id: string): Promise<SendResult> => {
    if (open.has(id)) return "queued";
    open.add(id);
    try {
      return await attempt(id);
    } catch {
      return "queued";
    } finally {
      open.delete(id);
    }
  };
  const lock = options.lock ?? ((run) => run());
  let running: Promise<number> | null = null;
  const pass = async (): Promise<number> => {
    const ids = (await options.queue.load(RIDE_SEND_QUEUE_KEY))
      .map((e) => e.id)
      .reverse();
    for (const id of ids) {
      await send(id);
    }
    return (await options.queue.load(RIDE_SEND_QUEUE_KEY)).length;
  };
  const state = async (id: string): Promise<QueueState> => {
    const refusals = await options.queue.load(REFUSED_KEY);
    for (const e of refusals) {
      const refusal = refusalOf(e);
      if (refusal?.[0] !== id) continue;
      const reason = refusal[1];
      if (
        typeof reason === "string" &&
        e.failures === (await options.files.read(id)).length
      )
        return { kind: "refused", reason };
    }
    const queued = await options.queue.load(RIDE_SEND_QUEUE_KEY);
    return queued.some((e) => e.id === id)
      ? { kind: "waiting" }
      : { kind: "none" };
  };
  const retry = async (id: string): Promise<SendResult> => {
    const all = await options.queue.load(REFUSED_KEY);
    const kept = await withoutRefusal(id);
    if (kept.length !== all.length) await options.queue.save(REFUSED_KEY, kept);
    return send(id);
  };
  return {
    send,
    queue,
    state,
    retry,
    drain: () => {
      if (!running)
        running = lock(pass).finally(() => {
          running = null;
        });
      return running;
    },
  };
};
