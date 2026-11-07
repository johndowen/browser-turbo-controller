import type { Library } from "@turbo/core";
import { IntervalsForm } from "./IntervalsForm.js";
import { RiderForm } from "./RiderForm.js";
import { useBack } from "./remoteNavigation.js";

/** Settings: the Rider's Profile, their integrations, and (later) their data. Back returns to the previous screen. */
export function SettingsScreen({ library, onChange, onBack, onRunSetup }: { library: Library; onChange: () => void; onBack: () => void; onRunSetup: () => void }) {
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
      <p>Back up, restore and delete your data will appear here.</p>
    </section>
  );
}
