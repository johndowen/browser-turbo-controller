import { listRides } from "./analysis.js";
import {
  createDataEngine,
  type DeviceStore,
  type EngineOptions,
  type Kind,
  type ServerAdapter,
} from "./dataEngine.js";
import { importFitFilesOnce } from "./fitImportModule.js";
import type { Thresholds } from "./outdoorLoad.js";
import {
  type FileImport,
  type FitFile,
  isOutdoorRideId,
  readOutdoorRide,
} from "./outdoorStore.js";
import {
  type RecordsRideClient,
  type RideRecordInfo,
  recordsRideAdapter,
} from "./recordsRideAdapter.js";
import { importedServerId, type RideFileStore } from "./ridefile.js";
import { rideServerAdapter } from "./rideServerAdapter.js";
import type { RideServer, RideUpload } from "./rideSync.js";

const hasFinishLine = (lines: readonly string[]): boolean => {
  if (readOutdoorRide([...lines]) !== null) return true;
  return lines.some((line) => {
    try {
      const parsed: unknown = JSON.parse(line);
      return (
        typeof parsed === "object" &&
        parsed !== null &&
        "type" in parsed &&
        parsed.type === "finish"
      );
    } catch {
      return false;
    }
  });
};

export interface RidesModuleOptions {
  readonly files: RideFileStore;
  readonly device: DeviceStore<RideUpload>;
  readonly server?: RideServer;
  readonly records?: RecordsRideClient;
  readonly engine?: EngineOptions;
  readonly localId?: (id: string) => string;
  readonly now?: () => number;
  readonly signedIn?: () => boolean;
}

export type RideSyncState =
  | { readonly kind: "saved" }
  | { readonly kind: "waiting" }
  | { readonly kind: "notSignedIn" }
  | { readonly kind: "refused"; readonly reason: string };

export interface RidesModule {
  list(): Promise<readonly RideUpload[]>;
  open(id: string): Promise<RideUpload | undefined>;
  finish(id: string): Promise<void>;
  importFit(
    files: readonly FitFile[],
    thresholds: Thresholds,
  ): Promise<FileImport[]>;
  delete(id: string): Promise<void>;
  isDeleted(id: string): Promise<boolean>;
  sync(): Promise<void>;
  reachedAccount(id: string): Promise<boolean>;
  state(id: string): Promise<RideSyncState>;
  retry(id: string): Promise<RideSyncState>;
}

export const RIDE_UPLOADS_KEY = "rides.uploads";
export const RIDE_UPLOAD_TIMES_KEY = "rides.uploadedAt";
const UPLOADED_KEY = "rides.uploaded";
const REFUSED_KEY = "rides.refused";
const TOMBSTONES_KEY = "rides.tombstones";
const FEED_KEY = "rides.feedPosition";

const rideKind: Kind<RideUpload> = {
  name: "rides",
  keyOf: (ride) => ride.id,
};

const uploadOnly = (
  adapter: ServerAdapter<RideUpload>,
): ServerAdapter<RideUpload> => ({
  ...adapter,
  pull: async () => [],
  pullChanges: async () => ({
    records: [],
    deleted: [],
    full: false,
  }),
});

interface Refusal {
  readonly id: string;
  readonly reason: string;
  readonly lineCount: number;
}

export const createRidesModule = (options: RidesModuleOptions): RidesModule => {
  const loadRefusals = async (): Promise<Map<string, Refusal>> => {
    const found = new Map<string, Refusal>();
    for (const e of await options.device.outbox.load(REFUSED_KEY)) {
      try {
        const parsed: unknown = JSON.parse(e.id);
        if (
          Array.isArray(parsed) &&
          typeof parsed[0] === "string" &&
          typeof parsed[1] === "string"
        )
          found.set(parsed[0], {
            id: parsed[0],
            reason: parsed[1],
            lineCount: e.failures,
          });
      } catch {}
    }
    return found;
  };
  const saveRefusals = (all: Map<string, Refusal>) =>
    options.device.outbox.save(
      REFUSED_KEY,
      [...all.values()].map((r) => ({
        id: JSON.stringify([r.id, r.reason]),
        failures: r.lineCount,
        lastTriedAt: 0,
      })),
    );
  let refusals = new Map<string, Refusal>();
  const lineCounts = new Map<string, number>();
  const engine = createDataEngine(
    rideKind,
    options.device,
    options.records
      ? uploadOnly(
          recordsRideAdapter(options.records, undefined, {
            skip: (ride) => {
              const r = refusals.get(ride.id);
              return r !== undefined && r.lineCount === ride.lines.length;
            },
            refused: (id, reason) => {
              refusals.set(id, {
                id,
                reason,
                lineCount: lineCounts.get(id) ?? 0,
              });
            },
          }),
        )
      : options.server && rideServerAdapter(options.server),
    options.engine,
  );
  const finish = async (id: string): Promise<void> => {
    const lines = await options.files.read(id);
    if (lines.length === 0) return;
    const one: RideFileStore = {
      ...options.files,
      read: async () => lines,
      ids: async () => {
        await options.files.ids();
        return [id];
      },
    };
    const summary = (await listRides(one))[0];
    if (!summary) return;
    await engine.save({
      id,
      startedAt: summary.startedAt,
      durationSeconds: summary.durationSeconds,
      load: summary.load,
      source: isOutdoorRideId(id) ? "fit" : "recorded",
      name: summary.name,
      summary: (({ id: _id, ...rest }) => rest)(summary),
      lines,
    });
    const waiting = await options.device.outbox.load(RIDE_UPLOADS_KEY);
    if (waiting.some((e) => e.id === id)) return;
    const uploaded = (await options.device.outbox.load(UPLOADED_KEY)).find(
      (e) => e.id === id,
    );
    if (
      uploaded
        ? uploaded.failures === lines.length
        : await engine.isConfirmed(id)
    )
      return;
    await options.device.outbox.save(RIDE_UPLOADS_KEY, [
      ...waiting,
      { id, failures: 0, lastTriedAt: 0 },
    ]);
  };
  const state = async (id: string): Promise<RideSyncState> => {
    const refused = (await loadRefusals()).get(id);
    if (refused && refused.lineCount === (await options.files.read(id)).length)
      return { kind: "refused", reason: refused.reason };
    const uploaded = (await options.device.outbox.load(UPLOADED_KEY)).find(
      (e) => e.id === id,
    );
    if (uploaded) {
      if (uploaded.failures === (await options.files.read(id)).length)
        return { kind: "saved" };
    } else if (await engine.isConfirmed(id)) return { kind: "saved" };
    if (options.signedIn && !options.signedIn()) return { kind: "notSignedIn" };
    return { kind: "waiting" };
  };
  const tombstone = async (ids: readonly string[]): Promise<void> => {
    const held = await options.device.outbox.load(TOMBSTONES_KEY);
    const known = new Set(held.map((e) => e.id));
    const added = ids.filter((id) => !known.has(id));
    if (added.length === 0) return;
    await options.device.outbox.save(TOMBSTONES_KEY, [
      ...held,
      ...[...new Set(added)].map((id) => ({
        id,
        failures: 0,
        lastTriedAt: 0,
      })),
    ]);
  };
  const isDeleted = async (id: string): Promise<boolean> => {
    const known = new Set(
      (await options.device.outbox.load(TOMBSTONES_KEY)).map((e) => e.id),
    );
    return known.has(id) || known.has(importedServerId(id));
  };
  const learnDeletions = async (): Promise<
    readonly RideRecordInfo[] | null
  > => {
    const records = options.records;
    if (!records?.changes) return null;
    try {
      const position = (await options.device.outbox.load(FEED_KEY))[0];
      const since = position ? position.failures : 0;
      const feed = await records.changes(since);
      await tombstone(feed.deleted);
      if (Number.isFinite(feed.cursor))
        await options.device.outbox.save(FEED_KEY, [
          { id: "position", failures: feed.cursor, lastTriedAt: 0 },
        ]);
      return feed.rides;
    } catch {
      return null;
    }
  };
  const module: RidesModule = {
    list: () => engine.list(),
    isDeleted,
    open: (id) => engine.open(id),
    finish,
    async importFit(files, thresholds) {
      const before = new Set(await options.files.ids());
      const results = await importFitFilesOnce(
        files,
        thresholds,
        options.files,
        isDeleted,
      );
      for (const id of await options.files.ids())
        if (!before.has(id)) await finish(id);
      return results;
    },
    async delete(id) {
      await tombstone([id, importedServerId(id)]);
      await engine.delete(id);
    },
    async sync() {
      const fed = await learnDeletions();
      refusals = await loadRefusals();
      for (const id of await options.files.ids())
        lineCounts.set(id, (await options.files.read(id)).length);
      for (const [id, r] of refusals)
        if (lineCounts.get(id) !== r.lineCount) refusals.delete(id);
      const confirmedBefore = new Set(
        (await options.device.outbox.load(UPLOADED_KEY)).map((e) => e.id),
      );
      const resend = async () => {
        if (!options.records || confirmedBefore.size === 0) return;
        let marked: string[];
        try {
          marked = (fed ?? (await options.records.list()))
            .filter((r) => r.fileMissing === true && confirmedBefore.has(r.id))
            .map((r) => r.id);
        } catch {
          return;
        }
        const stillWaiting = new Set(
          (await options.device.outbox.load(RIDE_UPLOADS_KEY)).map((e) => e.id),
        );
        for (const id of marked) {
          if (stillWaiting.has(id)) continue;
          try {
            const lines = await options.files.read(id);
            if (lines.length === 0) continue;
            const one: RideFileStore = {
              ...options.files,
              read: async () => lines,
              ids: async () => [id],
            };
            const summary = (await listRides(one))[0];
            if (!summary) continue;
            await options.records.upload({
              id,
              startedAt: summary.startedAt,
              durationSeconds: summary.durationSeconds,
              load: summary.load,
              source: isOutdoorRideId(id) ? "fit" : "recorded",
              name: summary.name,
              summary: (({ id: _id, ...rest }) => rest)(summary),
              lines,
            });
          } catch {}
        }
      };
      const waiting = new Map(
        (await options.device.outbox.load(RIDE_UPLOADS_KEY)).map((e) => [
          e.id,
          e,
        ]),
      );
      const uploaded = new Map(
        (await options.device.outbox.load(UPLOADED_KEY)).map((e) => [
          e.id,
          e.failures,
        ]),
      );
      const remember = async () => {
        await options.device.outbox.save(RIDE_UPLOADS_KEY, [
          ...waiting.values(),
        ]);
        await options.device.outbox.save(
          UPLOADED_KEY,
          [...uploaded].map(([id, lineCount]) => ({
            id,
            failures: lineCount,
            lastTriedAt: 0,
          })),
        );
      };
      for (const id of await options.files.ids()) {
        const lines = await options.files.read(id);
        if (lines.length === 0 || uploaded.get(id) === lines.length) continue;
        if (!hasFinishLine(lines)) continue;
        if (refusals.has(id)) {
          waiting.delete(id);
          continue;
        }
        if (!uploaded.has(id) && (await engine.isConfirmed(id))) {
          uploaded.set(id, lines.length);
          waiting.delete(id);
          continue;
        }
        if (!waiting.has(id))
          waiting.set(id, { id, failures: 0, lastTriedAt: 0 });
        await finish(id);
      }
      await remember();
      let failure: { readonly error: unknown } | undefined;
      try {
        await engine.sync();
      } catch (error) {
        failure = { error };
      }
      for (const id of refusals.keys()) waiting.delete(id);
      await saveRefusals(refusals);
      if (failure) {
        await remember();
        throw failure.error;
      }
      const held = new Set(await options.files.ids());
      const missing = (await engine.list()).filter(
        (r) => !r.summary && held.has(r.id),
      );
      if (missing.length > 0) {
        for (const r of missing) await finish(r.id);
        await engine.sync();
      }
      const times = new Map(
        (await options.device.outbox.load(RIDE_UPLOAD_TIMES_KEY)).map((e) => [
          e.id,
          e.failures,
        ]),
      );
      const confirmedNow: string[] = [];
      for (const id of [...waiting.keys()]) {
        if (!(await engine.isConfirmed(id))) continue;
        waiting.delete(id);
        uploaded.set(id, (await options.files.read(id)).length);
        confirmedNow.push(id);
      }
      const localId = options.localId ?? ((id: string) => id);
      const now = options.now ?? Date.now;
      for (const id of confirmedNow) times.set(localId(id), now());
      await remember();
      if (confirmedNow.length > 0)
        await options.device.outbox.save(
          RIDE_UPLOAD_TIMES_KEY,
          [...times].map(([id, at]) => ({ id, failures: at, lastTriedAt: 0 })),
        );
      await resend();
    },
    reachedAccount: (id) => engine.isConfirmed(id),
    state,
    async retry(id) {
      const held = await loadRefusals();
      held.delete(id);
      await saveRefusals(held);
      refusals = held;
      if (options.signedIn && !options.signedIn()) return state(id);
      await finish(id);
      await module.sync();
      return state(id);
    },
  };
  return module;
};
