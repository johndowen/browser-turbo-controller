import type { FileImport, Library } from "@turbo/core";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRiderSettings } from "./accountSettings.js";
import { CreatedWith } from "./CreatedWith.js";
import { Button } from "./components.js";
import { importResultText } from "./dayImportFit.js";
import { askFtpFirst, type DaySyncLine, syncDay } from "./daySync.js";
import {
  PlanMenuItems,
  type PlanMenuItemsProps,
} from "./PlannedWorkoutCard.js";
import { NoFtpDialog } from "./SyncIntervals.js";
import { useDismiss } from "./useDismiss.js";
import type { RideCommands } from "./waitingRides.js";

export type DaySyncState =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "busy" }
  | { phase: "done"; connected: number; lines: readonly DaySyncLine[] };

export function DaySyncView({
  label,
  state,
  onSync,
  onOpenConnections,
}: {
  label: string;
  state: DaySyncState;
  onSync: () => void;
  onOpenConnections: () => void;
}) {
  const running = state.phase === "running";
  return (
    <>
      <Button
        compact
        disabled={running}
        aria-busy={running ? true : undefined}
        onClick={onSync}
      >
        Sync this day
      </Button>
      {running ? <p role="status">Syncing this day…</p> : null}
      {state.phase === "busy" ? (
        <p role="status">Another sync is running. Try again when it ends.</p>
      ) : null}
      {state.phase === "done" ? (
        <>
          <ul aria-label={`Sync results for ${label}`}>
            {state.lines.map((l) => (
              <li key={l.source} role={l.failed ? "alert" : undefined}>
                <b>{l.source}</b>: {l.text}
              </li>
            ))}
          </ul>
          {state.connected === 0 ? (
            <>
              <p>No service is connected, so only your devices were synced.</p>
              <Button compact onClick={onOpenConnections}>
                Open Connections
              </Button>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}

export function DayMenu({
  label,
  date,
  canPlan,
  onPlan,
  commands,
  library,
  onImported,
  onResult,
  onError,
  canSync = false,
  onOpenConnections,
  planned,
  createdWith,
}: {
  createdWith?: string | null | undefined;
  planned?: Omit<PlanMenuItemsProps, "library" | "date"> | undefined;
  label: string;
  date: string;
  canPlan: boolean;
  onPlan: () => void;
  commands: RideCommands;
  library: Library;
  onImported: () => void;
  onResult: (result: FileImport[]) => void;
  onError: (message: string) => void;
  canSync?: boolean;
  onOpenConnections?: (() => void) | undefined;
}) {
  const [sync, setSync] = useState<DaySyncState>({ phase: "idle" });
  const [asking, setAsking] = useState(false);
  const rider = useRiderSettings(library);
  const [open, setOpen] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  useDismiss(open && !asking, [details], () => setOpen(false));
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
      setOpen(false);
      onResult(
        await commands.importFit(read, {
          ftp: rider.ftp,
          thresholdHeartRate: rider.thresholdHeartRate,
        }),
      );
      onImported();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  const thresholds = {
    ftp: rider.ftp,
    thresholdHeartRate: rider.thresholdHeartRate,
  };
  const runSync = async () => {
    setAsking(false);
    setSync({ phase: "running" });
    try {
      const r = await syncDay(date, { commands, library, thresholds });
      if (r.kind === "busy") {
        setSync({ phase: "busy" });
        return;
      }
      setSync({ phase: "done", connected: r.connected, lines: r.lines });
      onImported();
    } catch (e) {
      setSync({ phase: "idle" });
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  const startSync = () => {
    if (askFtpFirst({ commands, library, thresholds })) {
      setAsking(true);
    } else {
      void runSync();
    }
  };

  return (
    <details
      className="day-menu"
      ref={details}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !asking && details.current?.open) {
          details.current.open = false;
        }
      }}
    >
      <summary aria-label={`Menu for ${label}`}>⋯</summary>
      <div className="day-menu__panel">
        <CreatedWith name={createdWith} />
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
        {planned ? (
          <PlanMenuItems {...planned} library={library} date={date} />
        ) : null}
        <Button compact onClick={() => input.current?.click()}>
          Import a FIT file
        </Button>
        {canSync ? (
          <DaySyncView
            label={label}
            state={sync}
            onSync={startSync}
            onOpenConnections={() => onOpenConnections?.()}
          />
        ) : null}
        {asking
          ? createPortal(
              <NoFtpDialog
                onConfirm={() => void runSync()}
                onSetFtp={() => {
                  setAsking(false);
                  onOpenConnections?.();
                }}
                onCancel={() => setAsking(false)}
              />,
              document.body,
            )
          : null}
        <input
          ref={input}
          type="file"
          accept=".fit"
          multiple
          hidden
          onChange={(e) => void pick(e.target.files)}
        />
      </div>
    </details>
  );
}

export function ImportResults({
  label,
  result,
}: {
  label: string;
  result: readonly FileImport[];
}) {
  return (
    <ul
      className="day-import-results"
      aria-label={`Import results for ${label}`}
    >
      {result.map((r) => (
        <li key={r.name} role={r.status === "failed" ? "alert" : undefined}>
          <b>{r.name}</b>: {importResultText(r)}
        </li>
      ))}
    </ul>
  );
}

export function UploadFit({
  commands,
  library,
  onClose,
  onImported,
  onResult,
  onError,
}: {
  commands: RideCommands;
  library: Library;
  onClose: () => void;
  onImported: () => void;
  onResult: (result: FileImport[]) => void;
  onError: (message: string) => void;
}) {
  const rider = useRiderSettings(library);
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
      onClose();
      onResult(
        await commands.importFit(read, {
          ftp: rider.ftp,
          thresholdHeartRate: rider.thresholdHeartRate,
        }),
      );
      onImported();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      if (input.current) input.current.value = "";
    }
  };
  return (
    <>
      <Button onClick={() => input.current?.click()}>Upload FIT files…</Button>
      <input
        ref={input}
        type="file"
        accept=".fit"
        multiple
        hidden
        onChange={(e) => void pick(e.target.files)}
      />
    </>
  );
}
