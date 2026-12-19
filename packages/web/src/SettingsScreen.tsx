import {
  onlineManager,
  QueryClient,
  QueryClientContext,
} from "@tanstack/react-query";
import {
  AppleMusicAccount,
  backupChunks,
  type Devices,
  deleteAllData,
  type Library,
  type MusicSourceStore,
  parseBackup,
  type RideFileStore,
  restoreBackup,
  SpotifyAccount,
  type StoredWorkout,
  THEME_CHOICES,
  type ThemeChoice,
} from "@turbo/core";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AppleMusicConnection } from "./AppleMusicConnection.js";
import { readAccountData, restoreAccountPlans } from "./accountBackup.js";
import {
  type AccountBackupRides,
  accountBackupRides,
} from "./accountBackupRides.js";
import type { AccountPlan } from "./accountPlans.js";
import { mergeWorkouts } from "./accountWorkouts.js";
import {
  browserAppleMusicLink,
  localStorageAppleMusicSourceStore,
  localStorageAppleMusicTokenStore,
} from "./appleMusicLink.js";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import { Button, Section } from "./components.js";
import { askConfirm, useBack } from "./confirm.js";
import {
  crashReportsEnabled,
  reportSpotifyRefusal,
  setCrashReportsEnabled,
} from "./errorReporting.js";
import { ImportFit } from "./ImportFit.js";
import { IntervalsForm } from "./IntervalsForm.js";
import { localStorageMemory } from "./knownDevices.js";
import { PrivacyStatement } from "./PrivacyStatement.js";
import { type AccountRider, RiderForm } from "./RiderForm.js";
import {
  fetchStoredIndex,
  fetchStoredRide,
  rideDeletedThroughRides,
} from "./ridesSync.js";
import { HeaderAction, ScreenHeader } from "./ScreenHeader.js";
import { SpotifyConnection } from "./SpotifyConnection.js";
import { SyncIntervals } from "./SyncIntervals.js";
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
  applyTextSize,
  TEXT_SIZE_LABELS,
  TEXT_SIZES,
  useTextSize,
} from "./textSize.js";
import type { RideCommands } from "./waitingRides.js";

const unprovidedClient = new QueryClient();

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
            <Button
              variant={primary ? "primary" : "secondary"}
              onClick={onOpenAccount}
            >
              Account
            </Button>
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
        <p>Sign in to reach your account settings.</p>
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

function TextSizeChoice() {
  const size = useTextSize();
  return (
    <fieldset className="settings__choices">
      <legend>Text size</legend>
      {TEXT_SIZES.map((choice) => (
        <label key={choice} className="settings__choice">
          <input
            type="radio"
            name="text-size"
            checked={size === choice}
            onChange={() => applyTextSize(choice)}
          />{" "}
          {TEXT_SIZE_LABELS[choice]}
        </label>
      ))}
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

function skippedSentence(skipped: number): string {
  if (skipped === 0) return "";
  if (skipped === 1) return "1 deleted Ride was skipped. ";
  return `${skipped} deleted Rides were skipped. `;
}

export function SettingsScreen({
  library,
  rideFiles,
  commands,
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
  account: accountRider,
}: {
  library: Library;
  rideFiles: RideFileStore | null;
  commands?: RideCommands | null;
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
  account?: AccountRider | undefined;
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
  const [account] = useState(() => {
    if (spotify) return spotify;
    const created = new SpotifyAccount(
      browserSpotifyLink(),
      localStorageTokenStore(),
    );
    created.onConnectRefusal(reportSpotifyRefusal);
    return created;
  });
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
  const queryClient = useContext(QueryClientContext) ?? unprovidedClient;
  const signedInRider = who.state === "ready" && who.auth.user() !== null;
  const accountToken = async (): Promise<string | null> =>
    who.state === "ready" && signedInRider ? who.auth.token() : null;
  const backUp = async () => {
    setBackingUp(true);
    setBackup({ text: "Backing up…", failed: false });
    try {
      const token = await accountToken();
      let workouts: readonly StoredWorkout[] = library.workouts;
      let plans: readonly AccountPlan[] = library.plans;
      if (token) {
        const account = await readAccountData(queryClient, fetch, token);
        if (!account) {
          setBackup({
            text: "The account's Workouts and Planned Workouts could not be read, so no backup was saved.",
            failed: true,
          });
          return;
        }
        workouts = mergeWorkouts(library.workouts, account.workouts);
        plans = account.plans;
      }
      const parts: string[] = [];
      let rides: AccountBackupRides = {
        rideIds: [],
        readRide: async () => [],
        unnamed: [],
        preparing: [],
      };
      if (token) {
        const index = await fetchStoredIndex(token)().catch(() => null);
        if (!index) {
          setBackup({
            text: "The account's Rides could not be read, so no backup was saved.",
            failed: true,
          });
          return;
        }
        rides = await accountBackupRides({
          index,
          read: fetchStoredRide(async () => token),
        });
      }
      const { unnamed, preparing } = rides;
      for await (const chunk of backupChunks({
        profile: library.profileData,
        workouts,
        plans,
        rideIds: rides.rideIds,
        readRide: rides.readRide,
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
      setBackup({
        text: [
          "Backup saved.",
          ...(unnamed.length > 0
            ? [
                `The account holds no data for ${unnamed.join(", ")}, so ${unnamed.length === 1 ? "it was" : "they were"} left out.`,
              ]
            : []),
          ...(preparing.length > 0
            ? [
                `The data for ${preparing.join(", ")} is still being prepared, so ${preparing.length === 1 ? "it was" : "they were"} left out for now.`,
              ]
            : []),
        ].join(" "),
        failed: false,
      });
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
    const token = await accountToken();
    if (
      !(await askConfirm(
        token
          ? "Restoring replaces this device's Profile, Workouts and Ride Files with the contents of this backup. The backup's Planned Workouts are added to your account, replacing any on the same day; nothing else in your account is removed. This cannot be undone. Continue?"
          : "Restoring replaces ALL existing data (Profile, Workouts and Ride Files) with the contents of this backup. This cannot be undone. Replace everything?",
      ))
    ) {
      setBackup({
        text: "Restore cancelled. Nothing was changed.",
        failed: false,
      });
      return;
    }
    if (token && !onlineManager.isOnline()) {
      setBackup({
        text: "A connection is needed to restore.",
        failed: true,
      });
      return;
    }
    try {
      let accountIds: readonly string[] = [];
      if (token && commands?.restoreRides) {
        const index = await fetchStoredIndex(token)().catch(() => null);
        if (!index) {
          setBackup({
            text: "The account's Rides could not be read, so nothing was restored.",
            failed: true,
          });
          return;
        }
        accountIds = index.ids;
      }
      if (token) {
        const allSaved = await restoreAccountPlans(
          queryClient,
          fetch,
          token,
          parsed.backup.plans,
        );
        if (!allSaved) {
          setBackup({
            text: "The Planned Workouts were not all restored.",
            failed: true,
          });
          return;
        }
      }
      let skipped = 0;
      if (token && commands?.restoreRides) {
        await library.replaceAll(
          parsed.backup.profile,
          parsed.backup.workouts,
          parsed.backup.plans,
        );
        skipped = await commands.restoreRides(
          parsed.backup.rides,
          new Set(accountIds),
        );
      } else {
        skipped = await restoreBackup(parsed.backup, {
          library,
          rides: rideFiles,
          isDeleted: rideDeletedThroughRides,
        });
      }
      onDataChanged();
      setBackup({
        text: `Restored. ${skippedSentence(skipped)}Backups never include your intervals.icu key: enter it again under Connections.`,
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
        "Delete this device's data: its Profile, Workouts, Planned Workouts and Ride Files? Your account's data stays; delete the account from the Account screen. This cannot be undone. Back up first if you may want it.",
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
      setBackup({ text: "This device's data was deleted.", failed: false });
    } catch (e) {
      setBackup({ text: `Delete failed: ${errorMessage(e)}`, failed: true });
    }
  };
  return (
    <section aria-label="Settings" className="settings">
      <ScreenHeader
        title="Settings"
        action={<HeaderAction label="Back" icon="back" onClick={onBack} />}
      />
      <div className="settings__column">
        {showAccount ? (
          <Identity
            who={who}
            onOpenAccount={onOpenAccount}
            primary={!settingsFailed}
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
              <RiderForm
                library={library}
                onChange={onChange}
                account={accountRider}
              />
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
              <StepCountdownChoice />
            </Section>
            <Section title="Accessibility">
              <TextSizeChoice />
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
              {rideFiles && library.intervalsCredentials ? (
                <SyncIntervals
                  rideFiles={rideFiles}
                  library={library}
                  onSynced={onChange}
                  onOpenSettings={() => undefined}
                />
              ) : null}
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
              <Button onClick={backUp} disabled={backingUp || !signedInRider}>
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
                Delete this device's data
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
