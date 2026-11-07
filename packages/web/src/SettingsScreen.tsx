import { useRef, useState } from "react";
import { THEME_CHOICES, backupChunks, deleteAllData, parseBackup, restoreBackup, type Library, type RideFileStore, type ThemeChoice } from "@turbo/core";
import { ImportFit } from "./ImportFit.js";
import { IntervalsForm } from "./IntervalsForm.js";
import { RiderForm } from "./RiderForm.js";
import { askConfirm, useBack } from "./remoteNavigation.js";
import { downloadFile } from "./storage.js";

const THEME_LABELS: Record<ThemeChoice, string> = { system: "System", dark: "Dark", light: "Light" };

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Settings: the Rider's Profile, their integrations, and (later) their data. Back returns to the previous screen. */
export function SettingsScreen({ library, rideFiles, onChange, onBack, onRunSetup, onDataChanged }: { library: Library; rideFiles: RideFileStore | null; onChange: () => void; onBack: () => void; onRunSetup: () => void; onDataChanged: () => void }) {
  useBack(onBack);
  const [backup, setBackup] = useState<{ text: string; failed: boolean } | null>(null);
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
        rideIds: await rideFiles.ids(),
        readRide: (id) => rideFiles.read(id),
      })) {
        parts.push(chunk);
        // Let the screen repaint between Rides.
        await new Promise<void>((resolve) => setTimeout(resolve));
      }
      const day = new Date().toISOString().slice(0, 10);
      downloadFile(`turbo-backup-${day}.json`, new Blob(parts), "application/json");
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
    if (!(await askConfirm("Restoring replaces ALL existing data (Profile, Workouts and Ride Files) with the contents of this backup. This cannot be undone. Replace everything?"))) {
      setBackup({ text: "Restore cancelled. Nothing was changed.", failed: false });
      return;
    }
    try {
      await restoreBackup(parsed.backup, { library, rides: rideFiles });
      onDataChanged();
      setBackup({ text: "Restored. Backups never include your intervals.icu key: enter it again under Integrations.", failed: false });
    } catch (e) {
      setBackup({ text: `Restore failed: ${errorMessage(e)}`, failed: true });
    }
  };
  const deleteEverything = async () => {
    if (!rideFiles) return;
    if (!(await askConfirm("Delete ALL data: your Profile, every Workout and every Ride File? This cannot be undone. Back up first if you may want it."))) return;
    try {
      await deleteAllData({ library, rides: rideFiles });
      onDataChanged();
      setBackup({ text: "All data deleted.", failed: false });
    } catch (e) {
      setBackup({ text: `Delete failed: ${errorMessage(e)}`, failed: true });
    }
  };
  return (
    <section aria-label="Settings" style={{ maxWidth: 640 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" onClick={onBack}>
          ← Back
        </button>
        <h2 style={{ margin: 0 }}>Settings</h2>
      </div>
      <h3>Rider</h3>
      <p>
        <button type="button" onClick={onRunSetup}>
          Run setup again
        </button>
      </p>
      <RiderForm library={library} onChange={onChange} />
      <h3>Appearance</h3>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>Theme</legend>
        {THEME_CHOICES.map((choice) => (
          <label key={choice} style={{ display: "block", margin: "6px 0" }}>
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
      <h3>Integrations</h3>
      <IntervalsForm
        credentials={library.intervalsCredentials}
        onSave={async (athleteId, apiKey) => {
          const result = await library.setIntervalsCredentials(athleteId, apiKey);
          onChange();
          return result;
        }}
      />
      <h3>Data</h3>
      {rideFiles ? <ImportFit rideFiles={rideFiles} library={library} onImported={onDataChanged} onError={(m) => setBackup({ text: m, failed: true })} /> : null}
      <p>
        <button type="button" onClick={backUp} disabled={backingUp || !rideFiles}>
          Back up
        </button>{" "}
        <span style={{ color: "#666" }}>Saves your Profile, Workouts and Ride Files to one file. The intervals.icu key is never included.</span>
        {backup ? (
          <span role={backup.failed ? "alert" : "status"} style={{ color: backup.failed ? "#c0392b" : "#2e7d32" }}>
            {" "}
            {backup.text}
          </span>
        ) : null}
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
        <button type="button" onClick={() => fileInput.current?.click()} disabled={!rideFiles}>
          Restore
        </button>{" "}
        <span style={{ color: "#666" }}>Replaces all existing data with a backup file.</span>
      </p>
      <p>
        <button type="button" onClick={deleteEverything} disabled={!rideFiles}>
          Delete all data
        </button>
      </p>
    </section>
  );
}
