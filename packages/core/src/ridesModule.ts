import { listRides } from "./analysis.js";
import {
  createDataEngine,
  type DeviceStore,
  type EngineOptions,
  type Kind,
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
  type SyncPosition,
} from "./recordsRideAdapter.js";
import type { RideFileStore } from "./ridefile.js";
import { rideServerAdapter } from "./rideServerAdapter.js";
import type { RideServer, RideUpload } from "./rideSync.js";

export interface RidesModuleOptions {
  readonly files: RideFileStore;
  readonly device: DeviceStore<RideUpload>;
  readonly server?: RideServer;
  readonly records?: RecordsRideClient;
  readonly engine?: EngineOptions;
}

export interface RidesModule {
  list(): Promise<readonly RideUpload[]>;
  open(id: string): Promise<RideUpload | undefined>;
  finish(id: string): Promise<void>;
  importFit(
    files: readonly FitFile[],
    thresholds: Thresholds,
  ): Promise<FileImport[]>;
  delete(id: string): Promise<void>;
  sync(): Promise<void>;
  reachedAccount(id: string): Promise<boolean>;
}

const POSITION_KEY = "rides.position";
const positionOn = (device: DeviceStore<RideUpload>): SyncPosition => ({
  async load() {
    const held = (await device.outbox.load(POSITION_KEY))[0];
    return held ? Number(held.id) : null;
  },
  async save(position) {
    await device.outbox.save(POSITION_KEY, [
      { id: String(position), failures: 0, lastTriedAt: 0 },
    ]);
  },
});

const OUTBOX_KEY = "rides.uploads";
const UPLOADED_KEY = "rides.uploaded";

const rideKind: Kind<RideUpload> = {
  name: "rides",
  keyOf: (ride) => ride.id,
};

export const createRidesModule = (options: RidesModuleOptions): RidesModule => {
  const engine = createDataEngine(
    rideKind,
    options.device,
    options.records
      ? recordsRideAdapter(options.records, positionOn(options.device))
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
  };
  return {
    list: () => engine.list(),
    async open(id) {
      const ride = await engine.open(id);
      if (!ride || ride.lines.length > 0 || !options.records) return ride;
      const lines = await options.records.download(id);
      if (!lines) throw new Error("This Ride needs a connection to open.");
      return { ...ride, lines };
    },
    finish,
    async importFit(files, thresholds) {
      const before = new Set(await options.files.ids());
      const results = await importFitFilesOnce(
        files,
        thresholds,
        options.files,
      );
      for (const id of await options.files.ids())
        if (!before.has(id)) await finish(id);
      return results;
    },
    delete: (id) => engine.delete(id),
    async sync() {
      const waiting = new Map(
        (await options.device.outbox.load(OUTBOX_KEY)).map((e) => [e.id, e]),
      );
      const uploaded = new Map(
        (await options.device.outbox.load(UPLOADED_KEY)).map((e) => [
          e.id,
          e.failures,
        ]),
      );
      const remember = async () => {
        await options.device.outbox.save(OUTBOX_KEY, [...waiting.values()]);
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
        if (!uploaded.has(id) && (await engine.isConfirmed(id))) {
          uploaded.set(id, lines.length);
          continue;
        }
        if (!waiting.has(id))
          waiting.set(id, { id, failures: 0, lastTriedAt: 0 });
        await finish(id);
      }
      await remember();
      await engine.sync();
      const held = new Set(await options.files.ids());
      const missing = (await engine.list()).filter(
        (r) => !r.summary && held.has(r.id),
      );
      if (missing.length > 0) {
        for (const r of missing) await finish(r.id);
        await engine.sync();
      }
      for (const id of [...waiting.keys()]) {
        if (!(await engine.isConfirmed(id))) continue;
        waiting.delete(id);
        uploaded.set(id, (await options.files.read(id)).length);
      }
      await remember();
    },
    reachedAccount: (id) => engine.isConfirmed(id),
  };
};
