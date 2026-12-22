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

export interface RideOutbox {
  send(id: string): Promise<SendResult>;
  drain(): Promise<number>;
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
  const refuse = async (id: string, reason: string, count: number) => {
    const all = await options.queue.load(REFUSED_KEY);
    const kept = all.filter((e) => {
      try {
        const parsed: unknown = JSON.parse(e.id);
        return !(Array.isArray(parsed) && parsed[0] === id);
      } catch {
        return true;
      }
    });
    await options.queue.save(REFUSED_KEY, [
      ...kept,
      { id: JSON.stringify([id, reason]), failures: count, lastTriedAt: 0 },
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
  const send = async (id: string): Promise<SendResult> => {
    try {
      return await attempt(id);
    } catch {
      return "queued";
    }
  };
  const lock = options.lock ?? ((run) => run());
  let running: Promise<number> | null = null;
  const pass = async (): Promise<number> => {
    const ids = (await options.queue.load(RIDE_SEND_QUEUE_KEY))
      .map((e) => e.id)
      .reverse();
    for (const id of ids) {
      try {
        await send(id);
      } catch {}
    }
    return (await options.queue.load(RIDE_SEND_QUEUE_KEY)).length;
  };
  return {
    send,
    drain: () => {
      if (!running)
        running = lock(pass).finally(() => {
          running = null;
        });
      return running;
    },
  };
};
