// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  type FileImport,
  importFitFiles,
  type Library,
  type RideFileStore,
} from "@turbo/core";
import { useRef, useState } from "react";
import { accountEnabled, loadAuth } from "./auth.js";
import { Button } from "./components.js";
import { syncNow, syncRidesNow } from "./syncStatus.js";

const isSignedIn = async () => {
  if (!accountEnabled()) return false;
  try {
    return (await loadAuth()).user() !== null;
  } catch {
    return false;
  }
};

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

const importResultText = (r: FileImport) => {
  switch (r.status) {
    case "imported":
      return "Imported";
    case "duplicate":
    case "recorded":
      return `Skipped. ${r.message}`;
    case "failed":
      return `Failed. ${r.message}`;
  }
};

export function ImportFit({
  rideFiles,
  library,
  onImported,
  onError,
}: {
  rideFiles: RideFileStore;
  library: Library;
  onImported: () => void;
  onError: (message: string) => void;
}) {
  const [results, setResults] = useState<FileImport[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [unsynced, setUnsynced] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      const read = await Promise.all(
        [...files].map(async (f) => ({
          name: f.name,
          bytes: new Uint8Array(await f.arrayBuffer()),
        })),
      );
      setUnsynced(false);
      if (await isSignedIn()) {
        setWaiting(true);
        const got = await syncRidesNow().finally(() => setWaiting(false));
        setUnsynced(!got);
      }
      setResults(
        await importFitFiles(
          read,
          { ftp: library.ftp, thresholdHeartRate: library.thresholdHeartRate },
          rideFiles,
        ),
      );
      onImported();
      syncNow();
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <>
      <p>
        <Button disabled={importing} onClick={() => fileInput.current?.click()}>
          {importing ? "Importing…" : "Import FIT files"}
        </Button>
        {waiting ? (
          <span className="muted" role="status">
            {" "}
            Getting your synced Rides first, so none is added twice…
          </span>
        ) : null}
        <input
          ref={fileInput}
          type="file"
          accept=".fit"
          multiple
          hidden
          onChange={(e) => void importFiles(e.target.files)}
        />
      </p>
      {unsynced ? (
        <p className="muted" role="status">
          Could not get your synced Rides, so a Ride already on another device
          may be added again here.
        </p>
      ) : null}
      {results ? (
        <ul className="calendar-import-results" aria-label="Import results">
          {results.map((r, i) => (
            <li key={i} role={r.status === "failed" ? "alert" : undefined}>
              <b>{r.name}</b>: {importResultText(r)}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
