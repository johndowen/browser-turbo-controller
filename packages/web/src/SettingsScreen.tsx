import {
  AppleMusicAccount,
  backupChunks,
  CALORIES_ESTIMATE_NOTE,
  type Devices,
  deleteAllData,
  ENERGY_UNITS,
  type Library,
  type MusicSourceStore,
  parseBackup,
  type RideFileStore,
  restoreBackup,
  SpotifyAccount,
  THEME_CHOICES,
  type ThemeChoice,
} from "@turbo/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppleMusicConnection } from "./AppleMusicConnection.js";
import {
  browserAppleMusicLink,
  localStorageAppleMusicSourceStore,
  localStorageAppleMusicTokenStore,
} from "./appleMusicLink.js";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import { Button, PageHeader, Section } from "./components.js";
import { askConfirm, useBack } from "./confirm.js";
import {
  ENERGY_LABELS,
  readEnergyUnit,
  saveEnergyUnit,
} from "./energySetting.js";
import {
  crashReportsEnabled,
  setCrashReportsEnabled,
} from "./errorReporting.js";
import { ImportFit } from "./ImportFit.js";
import { IntervalsForm } from "./IntervalsForm.js";
import { Icon } from "./icons.js";
import { localStorageMemory } from "./knownDevices.js";
import { PrivacyStatement } from "./PrivacyStatement.js";
import { RiderForm } from "./RiderForm.js";
import { SpotifyConnection } from "./SpotifyConnection.js";
import {
  browserSpotifyLink,
  localStorageMusicSourceStore,
  localStorageTokenStore,
} from "./spotifyLink.js";
import {
  readStepCountdown,
  saveStepCountdown,
} from "./stepCountdownSetting.js";
import { downloadFile } from "./storage.js";
import {
  getSyncStatuses,
  type SyncStatus,
  subscribeSyncStatus,
  syncNow,
} from "./syncStatus.js";
import {
  applyTimerSize,
  readTimerSize,
  TIMER_SIZE_LABELS,
  TIMER_SIZES,
} from "./timerSize.js";

const THEME_LABELS: Record<ThemeChoice, string> = {
  system: "System",
  dark: "Dark",
  light: "Light",
};

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export type WhoState =
  | { state: "loading" }
  | { state: "unavailable" }
  | { state: "ready"; auth: AuthClient };

function useWho(load: () => Promise<AuthClient>): WhoState {
  const [who, setWho] = useState<WhoState>({ state: "loading" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once per screen
  useEffect(() => {
    let live = true;
    load().then(
      (auth) => live && setWho({ state: "ready", auth }),
      () => live && setWho({ state: "unavailable" }),
    );
    return () => {
      live = false;
    };
  }, []);
  return who;
}

export function settingsArrival(
  who: WhoState,
  status: SyncStatus,
): "loaded" | "loading" | "failed" {
  const signedIn = who.state === "ready" && who.auth.user() !== null;
  if (!signedIn || status.lastSyncedAt !== null) return "loaded";
  return status.phase === "failed" ? "failed" : "loading";
}

export function Identity({
  who,
  onOpenAccount,
  primary = false,
}: {
  who: WhoState;
  primary?: boolean;
  onOpenAccount?: (() => void) | undefined;
}) {
  if (who.state === "loading")
    return (
      <p role="status" className="muted">
        Checking sign-in…
      </p>
    );
  if (who.state === "unavailable")
    return (
      <div className="settings__identity">
        <p className="muted">Your account could not be checked right now.</p>
        {onOpenAccount ? (
          <div className="form-actions">
            <Button onClick={onOpenAccount}>Account</Button>
          </div>
        ) : null}
      </div>
    );
  const user = who.auth.user();
  const notice = who.auth.notice?.() ?? null;
  return (
    <div className="settings__identity">
      {user ? (
        <p>
          Signed in as <strong>{user.email ?? user.name ?? "you"}</strong>
        </p>
      ) : (
        <p>Sign in to keep your settings on every device.</p>
      )}
      {notice && !user ? <p role="alert">{notice}</p> : null}
      {onOpenAccount ? (
        <div className="form-actions">
          <Button
            variant={primary ? "primary" : "secondary"}
            onClick={onOpenAccount}
          >
            {user ? "Account" : "Sign in"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function TimerSizeChoice() {
  const [size, setSize] = useState(() => readTimerSize());
  return (
    <fieldset className="settings__choices">
      <legend>Ride timer size</legend>
      {TIMER_SIZES.map((choice) => (
        <label key={choice} className="settings__choice">
          <input
            type="radio"
            name="timer-size"
            checked={size === choice}
            onChange={() => {
              applyTimerSize(choice);
              setSize(choice);
            }}
          />{" "}
          {TIMER_SIZE_LABELS[choice]}
        </label>
      ))}
    </fieldset>
  );
}

function EnergyUnitChoice() {
  const [unit, setUnit] = useState(() => readEnergyUnit());
  return (
    <fieldset className="settings__choices">
      <legend>Show work as</legend>
      {ENERGY_UNITS.map((choice) => (
        <label key={choice} className="settings__choice">
          <input
            type="radio"
            name="energy-unit"
            checked={unit === choice}
            onChange={() => {
              saveEnergyUnit(choice);
              setUnit(choice);
            }}
          />{" "}
          {ENERGY_LABELS[choice]}
        </label>
      ))}
      <p className="muted">{CALORIES_ESTIMATE_NOTE}</p>
    </fieldset>
  );
}

function StepCountdownChoice() {
  const [on, setOn] = useState(() => readStepCountdown());
  return (
    <label className="settings__choice">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          saveStepCountdown(e.target.checked);
          setOn(e.target.checked);
        }}
      />{" "}
      Countdown before a hard Step starts or ends
    </label>
  );
}

export function SettingsScreen({
  library,
  rideFiles,
  onChange,
  onBack,
  onRunSetup,
  onDataChanged,
  onOpenAccount,
  connectionsOpen = false,
  deviceSearch,
  onForgetRemote,
  spotify,
  musicSources,
  appleMusic,
  appleMusicSources,
  loadAccount = loadAuth,
}: {
  library: Library;
  rideFiles: RideFileStore | null;
  onChange: () => void;
  onBack: () => void;
  onRunSetup: () => void;
  onDataChanged: () => void;
  onOpenAccount?: () => void;
  connectionsOpen?: boolean;
  deviceSearch?: Pick<Devices, "forgetAll">;
  onForgetRemote?: () => void;
  spotify?: SpotifyAccount;
  musicSources?: MusicSourceStore;
  appleMusic?: AppleMusicAccount;
  appleMusicSources?: MusicSourceStore;
  loadAccount?: () => Promise<AuthClient>;
}) {
  useBack(onBack);
  const showAccount = accountEnabled();
  const who = useWho(loadAccount);
  const syncStatus = useSyncExternalStore(
    subscribeSyncStatus,
    getSyncStatuses,
    getSyncStatuses,
  ).settings;
  const arrival = settingsArrival(who, syncStatus);
  const settingsLoading = arrival === "loading";
  const settingsFailed = arrival === "failed";
  const [account] = useState(
    () =>
      spotify ??
      new SpotifyAccount(browserSpotifyLink(), localStorageTokenStore()),
  );
  const [sources] = useState(
    () => musicSources ?? localStorageMusicSourceStore(),
  );
  const [apple] = useState(
    () =>
      appleMusic ??
      new AppleMusicAccount(
        browserAppleMusicLink(),
        localStorageAppleMusicTokenStore(),
      ),
  );
  const [appleSources] = useState(
    () => appleMusicSources ?? localStorageAppleMusicSourceStore(),
  );
  const [crashReports, setCrashReports] = useState(crashReportsEnabled);
  const [, redrawMusic] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the Library is replaced
  useEffect(() => {
    account.refresh();
    redrawMusic((n) => n + 1);
  }, [library]);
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
      await deleteAllData({
        library,
        rides: rideFiles,
        devices: {
          clear: () => {
            if (deviceSearch) deviceSearch.forgetAll();
            else localStorageMemory().clear();
            onForgetRemote?.();
          },
        },
      });
      onDataChanged();
      setBackup({ text: "All data deleted.", failed: false });
    } catch (e) {
      setBackup({ text: `Delete failed: ${errorMessage(e)}`, failed: true });
    }
  };
  return (
    <section aria-label="Settings" className="settings">
      <PageHeader
        title="Settings"
        className="settings__title"
        leading={
          <Button onClick={onBack}>
            <Icon name="back" /> Back
          </Button>
        }
      />
      <div className="settings__column">
        {showAccount ? (
          <Identity
            who={who}
            onOpenAccount={onOpenAccount}
            primary={settingsLoading}
          />
        ) : null}
        {settingsLoading ? (
          <p role="status" className="muted">
            Loading your settings…
          </p>
        ) : null}
        {settingsFailed ? (
          <>
            <p role="alert">
              Your settings could not be loaded
              {syncStatus.error ? `: ${syncStatus.error}` : "."}
            </p>
            <div className="form-actions">
              <Button variant="primary" onClick={syncNow}>
                Try again
              </Button>
            </div>
          </>
        ) : null}
        {settingsLoading || settingsFailed ? null : (
          <>
            <Section title="Profile" defaultOpen>
              <RiderForm library={library} onChange={onChange} />
              <div className="form-actions">
                <Button onClick={onRunSetup}>Run setup again</Button>
              </div>
            </Section>
            <Section title="Appearance">
              <fieldset className="settings__choices">
                <legend>Theme</legend>
                {THEME_CHOICES.map((choice) => (
                  <label key={choice} className="settings__choice">
                    <input
                      type="radio"
                      name="theme"
                      checked={library.theme === choice}
                      onChange={() =>
                        void library.setTheme(choice).then(onChange)
                      }
                    />{" "}
                    {THEME_LABELS[choice]}
                  </label>
                ))}
              </fieldset>
              <TimerSizeChoice />
              <StepCountdownChoice />
              <EnergyUnitChoice />
            </Section>
            <Section title="Connections" open={connectionsOpen}>
              <p className="muted">
                intervals.icu keeps your training history. Upload sends Rides
                you finish to it; Import brings Outdoor Rides in from it.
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
              <SpotifyConnection
                account={account}
                sources={sources}
                appleMusic={apple}
                onChange={() => redrawMusic((n) => n + 1)}
              />
              <AppleMusicConnection
                account={apple}
                sources={appleSources}
                spotify={account}
                onChange={() => redrawMusic((n) => n + 1)}
              />
            </Section>
          </>
        )}
        <Section title="Data">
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
              <Button onClick={backUp} disabled={backingUp || !rideFiles}>
                Back up
              </Button>{" "}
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
              <Button
                onClick={() => fileInput.current?.click()}
                disabled={!rideFiles}
              >
                Restore
              </Button>{" "}
              <span className="muted">
                Replaces all existing data with a backup file.
              </span>
            </p>
            <p>
              <Button
                variant="danger"
                onClick={deleteEverything}
                disabled={!rideFiles}
              >
                Delete all data
              </Button>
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
        </Section>
        <Section title="Privacy">
          <label className="settings__choice">
            <input
              type="checkbox"
              role="switch"
              aria-checked={crashReports}
              checked={crashReports}
              onChange={(e) => {
                setCrashReportsEnabled(e.target.checked);
                setCrashReports(e.target.checked);
              }}
            />{" "}
            Crash reports
          </label>
          <p className="muted">
            Anonymous crash reports are sent to help fix bugs
          </p>
        </Section>
        <Section title="What is stored about you">
          <PrivacyStatement />
        </Section>
      </div>
    </section>
  );
}
