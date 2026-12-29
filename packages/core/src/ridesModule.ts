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
} from "./outdoorStore.js";
import {
  type RecordsRideClient,
  recordsRideAdapter,
} from "./recordsRideAdapter.js";
import { importedServerId, type RideFileStore } from "./ridefile.js";
import { rideServerAdapter } from "./rideServerAdapter.js";
import type { RideServer, RideUpload } from "./rideSync.js";

export interface RidesModuleOptions {
  readonly files: RideFileStore;
  readonly device: DeviceStore<RideUpload>;
  readonly server?: RideServer;
  readonly records?: RecordsRideClient;
  readonly engine?: EngineOptions;
}

export type RideSyncState =
  | { readonly kind: "saved" }
  | { readonly kind: "waiting" }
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
  forgetFailedDeletions(): void;
  reachedAccount(id: string): Promise<boolean>;
}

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
    { ...options.engine, deleteOncePerOpen: true },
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
  const learnDeletions = async (): Promise<void> => {
    const records = options.records;
    if (!records?.changes) return;
    try {
      const position = (await options.device.outbox.load(FEED_KEY))[0];
      const since = position ? position.failures : 0;
      const feed = await records.changes(since);
      await tombstone(feed.deleted);
      if (Number.isFinite(feed.cursor))
        await options.device.outbox.save(FEED_KEY, [
          { id: "position", failures: feed.cursor, lastTriedAt: 0 },
        ]);
    } catch {}
  };
  const module: RidesModule = {
    list: () => engine.list(),
    isDeleted,
    open: (id) => engine.open(id),
    finish,
    async importFit(files, thresholds) {
      const counts = new Map<string, number>();
      for (const id of await options.files.ids())
        counts.set(id, (await options.files.read(id)).length);
      const before = new Set(counts.keys());
      const results = await importFitFilesOnce(
        files,
        thresholds,
        options.files,
        isDeleted,
      );
      for (const id of await options.files.ids()) {
        if (
          !before.has(id) ||
          (await options.files.read(id)).length !== counts.get(id)
        )
          await finish(id);
      }
      return results;
    },
    async delete(id) {
      await tombstone([id, importedServerId(id)]);
      await engine.delete(id);
    },
    async sync() {
      await learnDeletions();
      refusals = await loadRefusals();
      for (const id of await options.files.ids())
        lineCounts.set(id, (await options.files.read(id)).length);
      for (const [id, r] of refusals)
        if (lineCounts.get(id) !== r.lineCount) refusals.delete(id);
      let failure: { readonly error: unknown } | undefined;
      try {
        await engine.sync();
      } catch (error) {
        failure = { error };
      }
      await saveRefusals(refusals);
      if (failure) throw failure.error;
    },
    forgetFailedDeletions: () => engine.forgetFailedDeletes(),
    reachedAccount: (id) => engine.isConfirmed(id),
  };
  return module;
};
