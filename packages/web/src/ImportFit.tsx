// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  type FileImport,
  importFitFiles,
  type Library,
  type RideFileStore,
} from "@turbo/core";
import { useRef, useState } from "react";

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

/** Import FIT files as Outdoor Rides, with a per-file result list. Used by the Calendar and Settings. */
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
      setResults(
        await importFitFiles(
          read,
          { ftp: library.ftp, thresholdHeartRate: library.thresholdHeartRate },
          rideFiles,
        ),
      );
      onImported();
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
        <button
          type="button"
          disabled={importing}
          onClick={() => fileInput.current?.click()}
        >
          {importing ? "Importing…" : "Import FIT files"}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".fit"
          multiple
          hidden
          onChange={(e) => void importFiles(e.target.files)}
        />
      </p>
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
