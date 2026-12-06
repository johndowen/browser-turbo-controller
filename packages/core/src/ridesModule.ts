import { listRides } from "./analysis.js";
import {
  createDataEngine,
  type DeviceStore,
  type EngineOptions,
  type Kind,
} from "./dataEngine.js";
import type { Thresholds } from "./outdoorLoad.js";
import {
  type FileImport,
  type FitFile,
  importFitFiles,
  isOutdoorRideId,
} from "./outdoorStore.js";
import {
  type RecordsRideClient,
  recordsRideAdapter,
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

const rideKind: Kind<RideUpload> = {
  name: "rides",
  keyOf: (ride) => ride.id,
};

export const createRidesModule = (options: RidesModuleOptions): RidesModule => {
  const engine = createDataEngine(
    rideKind,
    options.device,
    options.records
      ? recordsRideAdapter(options.records)
      : options.server && rideServerAdapter(options.server),
    options.engine,
  );
  const finish = async (id: string): Promise<void> => {
    const summary = (await listRides(options.files)).find((r) => r.id === id);
    if (!summary) return;
    await engine.save({
      id,
      startedAt: summary.startedAt,
      durationSeconds: summary.durationSeconds,
      load: summary.load,
      source: isOutdoorRideId(id) ? "fit" : "recorded",
      name: summary.name,
      lines: await options.files.read(id),
    });
  };
  return {
    list: () => engine.list(),
    open: (id) => engine.open(id),
    finish,
    async importFit(files, thresholds) {
      const before = new Set(await options.files.ids());
      const results = await importFitFiles(files, thresholds, options.files);
      for (const id of await options.files.ids())
        if (!before.has(id)) await finish(id);
      return results;
    },
    delete: (id) => engine.delete(id),
    sync: () => engine.sync(),
    reachedAccount: (id) => engine.isConfirmed(id),
  };
};
