import type { Library } from "@turbo/core";
import { IntervalsForm } from "./IntervalsForm.js";
import { ProfileForm } from "./ProfileForm.js";
import { useBack } from "./remoteNavigation.js";
import { RiderWeightForm } from "./RiderWeightForm.js";

/** Settings: the Rider's Profile, their integrations, and (later) their data. Back returns to the previous screen. */
export function SettingsScreen({ library, onChange, onBack }: { library: Library; onChange: () => void; onBack: () => void }) {
  useBack(onBack);
  return (
    <section aria-label="Settings" style={{ maxWidth: 640 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" onClick={onBack}>
          ← Back
        </button>
        <h2 style={{ margin: 0 }}>Settings</h2>
      </div>
      <h3>Rider</h3>
      <ProfileForm
        ftp={library.ftp}
        onSave={async (ftp) => {
          const result = await library.setFtp(ftp);
          onChange();
          return result;
        }}
      />
      <RiderWeightForm
        weight={library.riderWeight}
        onSave={async (kilograms) => {
          const result = await library.setRiderWeight(kilograms);
          onChange();
          return result;
        }}
      />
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
      <p>Back up, restore and delete your data will appear here.</p>
    </section>
  );
}
