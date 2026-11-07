import { useState } from "react";
import { backupChunks, type Library, type RideFileStore } from "@turbo/core";
import { IntervalsForm } from "./IntervalsForm.js";
import { RiderForm } from "./RiderForm.js";
import { useBack } from "./remoteNavigation.js";
import { downloadFile } from "./storage.js";

/** Settings: the Rider's Profile, their integrations, and (later) their data. Back returns to the previous screen. */
export function SettingsScreen({ library, rideFiles, onChange, onBack, onRunSetup }: { library: Library; rideFiles: RideFileStore | null; onChange: () => void; onBack: () => void; onRunSetup: () => void }) {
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
      setBackup({ text: `Backup failed: ${e instanceof Error ? e.message : String(e)}`, failed: true });
    } finally {
      setBackingUp(false);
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
      <p>Restore and delete your data will appear here.</p>
    </section>
  );
}
