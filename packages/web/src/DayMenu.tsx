import type { FileImport, Library, RideFileStore } from "@turbo/core";
import { useRef, useState } from "react";
import { useRiderSettings } from "./accountSettings.js";
import { Button } from "./components.js";
import { importFitForDay, importResultText } from "./dayImportFit.js";

export function DayMenu({
  label,
  canPlan,
  onPlan,
  rideFiles,
  library,
  onImported,
  onError,
}: {
  label: string;
  canPlan: boolean;
  onPlan: () => void;
  rideFiles: RideFileStore;
  library: Library;
  onImported: () => void;
  onError: (message: string) => void;
}) {
  const rider = useRiderSettings(library);
  const [result, setResult] = useState<FileImport[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const pick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const read = await Promise.all(
        [...files].map(async (f) => ({
          name: f.name,
          bytes: new Uint8Array(await f.arrayBuffer()),
        })),
      );
      setResult(
        await importFitForDay(
          read,
          { ftp: rider.ftp, thresholdHeartRate: rider.thresholdHeartRate },
          rideFiles,
        ),
      );
      onImported();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  return (
    <details className="day-menu">
      <summary aria-label={`Menu for ${label}`}>⋯</summary>
      <div className="day-menu__panel">
        {canPlan ? (
          <Button
            compact
            className="plan-add"
            aria-label={`Plan a Workout on ${label}`}
            onClick={onPlan}
          >
            Plan
          </Button>
        ) : null}
        <Button compact onClick={() => input.current?.click()}>
          Import a FIT file
        </Button>
        <input
          ref={input}
          type="file"
          accept=".fit"
          hidden
          onChange={(e) => void pick(e.target.files)}
        />
        {result ? (
          <ul aria-label={`Import results for ${label}`}>
            {result.map((r) => (
              <li
                key={r.name}
                role={r.status === "failed" ? "alert" : undefined}
              >
                <b>{r.name}</b>: {importResultText(r)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
