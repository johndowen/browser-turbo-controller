import type {
  FileImport,
  FitFile,
  RideFileStore,
  Thresholds,
} from "@turbo/core";
import { importFitThroughRides } from "./ridesSync.js";
import { syncNow } from "./syncStatus.js";

export const importResultText = (r: FileImport) => {
  switch (r.status) {
    case "imported":
      return "Imported";
    case "route-added":
      return "Route added";
    case "duplicate":
    case "recorded":
      return `Skipped. ${r.message}`;
    case "failed":
      return `Failed. ${r.message}`;
  }
};

export async function importFitForDay(
  files: readonly FitFile[],
  thresholds: Thresholds,
  store: RideFileStore,
): Promise<FileImport[]> {
  const results = await importFitThroughRides(files, thresholds, store);
  syncNow();
  return results;
}
