import {
  deleteOutdoorRide,
  enterOutdoorLoad,
  type FileImport,
  type FitFile,
  listRides,
  type OutdoorAction,
  type RideFileStore,
  type RideSummary,
  type Thresholds,
} from "@turbo/core";
import { importFitForDay } from "./dayImportFit.js";
import { deleteRideThroughRides } from "./ridesSync.js";
import { syncNow } from "./syncStatus.js";

export interface WaitingRides {
  list(): Promise<RideSummary[]>;
  lines(id: string): Promise<string[] | null>;
}

export interface RideCommands {
  importFit(
    files: readonly FitFile[],
    thresholds: Thresholds,
  ): Promise<FileImport[]>;
  enterLoad(
    id: string,
    load: number,
    thresholds: Thresholds,
  ): Promise<OutdoorAction>;
  deleteOutdoorRide(id: string): Promise<OutdoorAction>;
  deleteRide(id: string): Promise<void>;
}

export function waitingRidesFrom(store: RideFileStore): WaitingRides {
  return {
    list: () => listRides(store),
    lines: async (id) =>
      (await store.ids()).includes(id) ? store.read(id) : null,
  };
}

export function rideCommandsFrom(store: RideFileStore): RideCommands {
  return {
    importFit: (files, thresholds) => importFitForDay(files, thresholds, store),
    enterLoad: (id, load, thresholds) =>
      enterOutdoorLoad(store, id, load, thresholds),
    deleteOutdoorRide: async (id) => {
      const result = await deleteOutdoorRide(store, id);
      if (result.ok) {
        await deleteRideThroughRides(id, store);
        syncNow();
      }
      return result;
    },
    deleteRide: (id) => deleteRideThroughRides(id, store),
  };
}
