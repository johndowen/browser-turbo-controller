import {
  AppleMusicAccount,
  type Library,
  type MusicSourceStore,
  SpotifyAccount,
  THEME_CHOICES,
  type ThemeChoice,
} from "@turbo/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AiToolsSection,
  aiToolsAddAllowed,
  aiToolsAddSave,
} from "./AiTools.js";
import { AppleMusicConnection } from "./AppleMusicConnection.js";
import { accountSeasonPlan } from "./accountSettings.js";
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
import {
  countSentDays,
  IntervalsCalendarSwitch,
  intervalsCalendarOn,
  intervalsCalendarSave,
  intervalsOffQuestion,
  removeSentDays,
  sendPlannedDays,
} from "./IntervalsCalendar.js";
import { IntervalsForm } from "./IntervalsForm.js";
import { PrivacyStatement } from "./PrivacyStatement.js";
import { type AccountRider, RiderForm } from "./RiderForm.js";
import { HeaderAction, ScreenHeader } from "./ScreenHeader.js";
import {
  peakOfferAgain,
  SeasonPlanSettings,
  seasonPlanSave,
} from "./SeasonPlanSettings.js";
import { todayText } from "./SetupFlow.js";
import { SpotifyConnection } from "./SpotifyConnection.js";
import { SyncIntervals } from "./SyncIntervals.js";
import { putIntervalsConnection } from "./settingsSync.js";
import {
  browserSpotifyLink,
  localStorageMusicSourceStore,
  localStorageTokenStore,
} from "./spotifyLink.js";
import {
  readStepCountdown,
  saveStepCountdown,
} from "./stepCountdownSetting.js";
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
import { WhatsNewSection } from "./WhatsNew.js";
import type { RideCommands } from "./waitingRides.js";
import { WHATS_NEW } from "./whatsNew.js";

const THEME_LABELS: Record<ThemeChoice, string> = {
  system: "System",
  dark: "Dark",
  light: "Light",
};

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

export function SettingsScreen({
  library,
  commands,
  onChange,
  onBack,
  onRunSetup,
  onDataChanged,
  onOpenAccount,
  connectionsOpen = false,
  spotify,
  musicSources,
  appleMusic,
  appleMusicSources,
  loadAccount = loadAuth,
  account: accountRider,
  fitnessToday = null,
}: {
  fitnessToday?: number | null;
  library: Library;
  commands: RideCommands | null;
  onChange: () => void;
  onBack: () => void;
  onRunSetup: () => void;
  onDataChanged: () => void;
  onOpenAccount?: () => void;
  connectionsOpen?: boolean;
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
  const [importError, setImportError] = useState<string | null>(null);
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
            <p role="alert">Your settings could not be loaded.</p>
            {syncStatus.error ? (
              <details>
                <summary>What happened</summary>
                <p className="muted">{syncStatus.error}</p>
              </details>
            ) : null}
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
            <Section title="Season plan">
              <SeasonPlanSettings
                plan={accountSeasonPlan(accountRider?.values ?? {})}
                today={todayText()}
                onSave={seasonPlanSave(accountRider)}
                fitnessToday={fitnessToday}
                offerDeclined={accountRider?.values?.peakOfferDeclined === true}
                onOfferAgain={peakOfferAgain(accountRider)}
              />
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
                toAccount={
                  who.state === "ready" && who.auth.user()
                    ? async () =>
                        putIntervalsConnection(
                          fetch,
                          await who.auth.token(),
                          library.intervalsCredentials,
                          Date.now(),
                        )
                    : null
                }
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
              {who.state === "ready" && who.auth.user() ? (
                <IntervalsCalendarSwitch
                  connect={async () =>
                    putIntervalsConnection(
                      fetch,
                      await who.auth.token(),
                      library.intervalsCredentials,
                      Date.now(),
                    )
                  }
                  connected={Boolean(library.intervalsCredentials)}
                  on={intervalsCalendarOn(accountRider?.values)}
                  onSave={
                    intervalsCalendarSave(accountRider) ?? (async () => {})
                  }
                  send={async () =>
                    sendPlannedDays(
                      fetch,
                      await who.auth.token(),
                      new Date().getTimezoneOffset(),
                    )
                  }
                  off={{
                    count: async () =>
                      countSentDays(
                        fetch,
                        await who.auth.token(),
                        new Date().getTimezoneOffset(),
                      ),
                    ask: (n) => askConfirm(intervalsOffQuestion(n)),
                    remove: async () =>
                      removeSentDays(
                        fetch,
                        await who.auth.token(),
                        new Date().getTimezoneOffset(),
                      ),
                  }}
                />
              ) : null}
              {commands && library.intervalsCredentials ? (
                <SyncIntervals
                  commands={commands}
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
            {who.state === "ready" && who.auth.user() ? (
              <AiToolsSection
                token={() => who.auth.token()}
                addAllowed={aiToolsAddAllowed(accountRider?.values)}
                onAddAllowed={aiToolsAddSave(accountRider)}
              />
            ) : null}
          </>
        )}
        <Section title="Data">
          {commands ? (
            <ImportFit
              commands={commands}
              library={library}
              onImported={onDataChanged}
              onError={setImportError}
            />
          ) : null}
          {importError ? (
            <p role="alert" className="msg--error">
              {importError}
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
        <WhatsNewSection items={WHATS_NEW} />
      </div>
    </section>
  );
}
