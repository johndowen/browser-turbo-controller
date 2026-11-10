import {
  backupChunks,
  deleteAllData,
  type Library,
  parseBackup,
  type RideFileStore,
  restoreBackup,
  THEME_CHOICES,
  type ThemeChoice,
} from "@turbo/core";
import { useRef, useState } from "react";
import { askConfirm, useBack } from "./confirm.js";
import { ImportFit } from "./ImportFit.js";
import { IntervalsForm } from "./IntervalsForm.js";
import { Icon } from "./icons.js";
import { RiderForm } from "./RiderForm.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { downloadFile } from "./storage.js";

const THEME_LABELS: Record<ThemeChoice, string> = {
  system: "System",
  dark: "Dark",
  light: "Light",
};

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/** Settings: the Rider's Profile, their integrations, and (later) their data. Back returns to the previous screen. */
export function SettingsScreen({
  library,
  rideFiles,
  onChange,
  onBack,
  onRunSetup,
  onDataChanged,
  onOpenHelp,
  connectionsOpen = false,
}: {
  library: Library;
  rideFiles: RideFileStore | null;
  onChange: () => void;
  onBack: () => void;
  onRunSetup: () => void;
  onDataChanged: () => void;
  onOpenHelp: () => void;
  /** Open the Connections section on arrival (from Help). */
  connectionsOpen?: boolean;
}) {
  useBack(onBack);
  const [backup, setBackup] = useState<{
    text: string;
    failed: boolean;
  } | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const backUp = async () => {
    if (!rideFiles) return;
    setBackingUp(true);
    setBackup({ text: "Backing up…", failed: false });
    try {
      const parts: string[] = [];
      for await (const chunk of backupChunks({
        profile: library.profileData,
        workouts: library.workouts,
        plans: library.plans,
        rideIds: await rideFiles.ids(),
        readRide: (id) => rideFiles.read(id),
      })) {
        parts.push(chunk);
        // Let the screen repaint between Rides.
        await new Promise<void>((resolve) => setTimeout(resolve));
      }
      const day = new Date().toISOString().slice(0, 10);
      downloadFile(
        `turbo-backup-${day}.json`,
        new Blob(parts),
        "application/json",
      );
      setBackup({ text: "Backup saved.", failed: false });
    } catch (e) {
      setBackup({ text: `Backup failed: ${errorMessage(e)}`, failed: true });
    } finally {
      setBackingUp(false);
    }
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const restore = async (file: File) => {
    if (!rideFiles) return;
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      setBackup({ text: parsed.message, failed: true });
      return;
    }
    if (
      !(await askConfirm(
        "Restoring replaces ALL existing data (Profile, Workouts and Ride Files) with the contents of this backup. This cannot be undone. Replace everything?",
      ))
    ) {
      setBackup({
        text: "Restore cancelled. Nothing was changed.",
        failed: false,
      });
      return;
    }
    try {
      await restoreBackup(parsed.backup, { library, rides: rideFiles });
      onDataChanged();
      setBackup({
        text: "Restored. Backups never include your intervals.icu key: enter it again under Connections.",
        failed: false,
      });
    } catch (e) {
      setBackup({ text: `Restore failed: ${errorMessage(e)}`, failed: true });
    }
  };
  const deleteEverything = async () => {
    if (!rideFiles) return;
    if (
      !(await askConfirm(
        "Delete ALL data: your Profile, every Workout and every Ride File? This cannot be undone. Back up first if you may want it.",
      ))
    )
      return;
    try {
      await deleteAllData({ library, rides: rideFiles });
      onDataChanged();
      setBackup({ text: "All data deleted.", failed: false });
    } catch (e) {
      setBackup({ text: `Delete failed: ${errorMessage(e)}`, failed: true });
    }
  };
  return (
    <section aria-label="Settings" className="settings">
      <ScreenHeader
        library={library}
        screen="settings"
        title="Settings"
        className="settings__title"
        leading={
          <button type="button" onClick={onBack}>
            <Icon name="back" /> Back
          </button>
        }
      />
      <div className="settings__column">
        <div className="form-actions">
          <button type="button" onClick={onOpenHelp}>
            Help
          </button>
        </div>
        <details className="card settings__section" open>
          <summary>
            <h3>Profile</h3>
          </summary>
          <RiderForm library={library} onChange={onChange} />
          <div className="form-actions">
            <button type="button" onClick={onRunSetup}>
              Run setup again
            </button>
          </div>
        </details>
        <details className="card settings__section">
          <summary>
            <h3>Appearance</h3>
          </summary>
          <fieldset className="settings__choices">
            <legend>Theme</legend>
            {THEME_CHOICES.map((choice) => (
              <label key={choice} className="settings__choice">
                <input
                  type="radio"
                  name="theme"
                  checked={library.theme === choice}
                  onChange={() => void library.setTheme(choice).then(onChange)}
                />{" "}
                {THEME_LABELS[choice]}
              </label>
            ))}
          </fieldset>
        </details>
        <details className="card settings__section" open={connectionsOpen}>
          <summary>
            <h3>Connections</h3>
          </summary>
          <p className="muted">
            intervals.icu keeps your training history. Upload sends Rides you
            finish to it; Import brings Outdoor Rides in from it.
          </p>
          <IntervalsForm
            credentials={library.intervalsCredentials}
            onSave={async (athleteId, apiKey) => {
              const result = await library.setIntervalsCredentials(
                athleteId,
                apiKey,
              );
              onChange();
              return result;
            }}
          />
        </details>
        <details className="card settings__section">
          <summary>
            <h3>Data</h3>
          </summary>
          {rideFiles ? (
            <ImportFit
              rideFiles={rideFiles}
              library={library}
              onImported={onDataChanged}
              onError={(m) => setBackup({ text: m, failed: true })}
            />
          ) : null}
          <details className="settings__disclosure">
            <summary>Backup, restore and delete</summary>
            <p>
              <button
                type="button"
                onClick={backUp}
                disabled={backingUp || !rideFiles}
              >
                Back up
              </button>{" "}
              <span className="muted">
                Saves your Profile, Workouts and Ride Files to one file. The
                intervals.icu key is never included.
              </span>
            </p>
            <p>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                hidden
                aria-label="Backup file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void restore(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={!rideFiles}
              >
                Restore
              </button>{" "}
              <span className="muted">
                Replaces all existing data with a backup file.
              </span>
            </p>
            <p>
              <button
                type="button"
                onClick={deleteEverything}
                disabled={!rideFiles}
              >
                Delete all data
              </button>
            </p>
          </details>
          {backup ? (
            <p
              role={backup.failed ? "alert" : "status"}
              className={backup.failed ? "msg--error" : "msg--ok"}
            >
              {backup.text}
            </p>
          ) : null}
        </details>
      </div>
    </section>
  );
}
