import {
  devices as buildDevices,
  type DeviceKind,
  type Devices,
  findInterruptedRide,
  type InterruptedRide,
  type KnownDevice,
  Library,
  Ride,
  type RideFileStore,
  SpotifyAccount,
} from "@turbo/core";
import { useEffect, useReducer, useRef, useState } from "react";
import { BottomMenu } from "./BottomMenu.js";
import { btLog, logAdapter } from "./btLog.js";
import { CalendarView } from "./CalendarView.js";
import { askConfirm, ConfirmHost } from "./confirm.js";
import { DevicesScreen } from "./DevicesScreen.js";
import { FitnessView } from "./FitnessView.js";
import { HelpScreen } from "./HelpScreen.js";
import { localStorageMemory } from "./knownDevices.js";
import { type Screen, showsMenu } from "./menu.js";
import { OnboardingDialog } from "./OnboardingDialog.js";
import { ResumeBanner } from "./ResumeBanner.js";
import {
  createSimulation,
  RideScreen,
  type RideScreenProps,
} from "./RideScreen.js";
import { backFromDevices, openDevices, type RideDetour } from "./rideDetour.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { useScrollToTop } from "./scrollToTop.js";
import {
  browserSpotifyLink,
  localStorageMusicSourceStore,
  localStorageTokenStore,
} from "./spotifyLink.js";
import {
  indexedDbLibraryStore,
  indexedDbRideFileStore,
  requestPersistentStorage,
} from "./storage.js";
import { applyTheme } from "./theme.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";
import { webBluetoothPort } from "./webBluetooth.js";
import {
  chooseWelcome,
  closeOnboarding,
  initialOnboarding,
  type OnboardingStep,
} from "./welcomeFlow.js";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function App() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [rideFiles, setRideFiles] = useState<RideFileStore | null>(null);
  const [interrupted, setInterrupted] = useState<InterruptedRide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  // Kept while riding, so Back from the Ride screen returns to where the Rider was.
  const [screen, setScreen] = useState<Screen>("workouts");
  const showWorkouts = () => setScreen("workouts");
  const [dataVersion, setDataVersion] = useState(0);
  const [help, setHelp] = useState(false);
  const [openConnections, setOpenConnections] = useState(false);
  const [onboarding, setOnboarding] = useState<OnboardingStep | null>(null);
  // Owns the paired devices for the whole session, so leaving a Ride keeps them.
  const memory = useRef(localStorageMemory()).current;
  const known = (kind: DeviceKind): readonly KnownDevice[] => {
    try {
      return memory.list(kind);
    } catch {
      return [];
    }
  };
  // One owner of the paired devices for the whole session, so leaving a Ride keeps them.
  const devices = useRef<Devices>(
    buildDevices({
      memory,
      bluetooth: webBluetoothPort(),
      timer: {
        now: () => Date.now(),
        every: (ms, fn) => {
          const id = setInterval(fn, ms);
          return () => clearInterval(id);
        },
      },
      log: btLog,
    }),
  ).current;
  useEffect(() => {
    if (!btLog) return;
    const stops = [logAdapter(btLog)];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  // Looks for Known devices from the moment the app opens, and again whenever
  // the Rider returns to the page.
  useEffect(() => {
    devices.start();
    const back = () => {
      if (document.visibilityState === "visible") devices.search();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      devices.stop();
    };
  }, [devices]);
  // Visiting Devices from the pre-Ride screen keeps the Workout, so Back returns to it.
  const [detour, setDetour] = useState<RideDetour<RideScreenProps["source"]>>({
    workout: null,
    onDevices: false,
  });
  const riding = detour.workout;
  // One Spotify sign-in and one set of Music Sources for Settings and the Ride.
  const [spotify] = useState(
    () => new SpotifyAccount(browserSpotifyLink(), localStorageTokenStore()),
  );
  const [musicSources] = useState(() => localStorageMusicSourceStore());
  const setRiding = (source: RideScreenProps["source"] | null) =>
    setDetour({ workout: source, onDevices: false });
  // Library mutates in place; bump to re-render after each change.
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    void requestPersistentStorage();
    indexedDbLibraryStore()
      .then((store) => Library.open(store, () => crypto.randomUUID()))
      .then(setLibrary)
      .catch((e: unknown) => setError(message(e)));
    indexedDbRideFileStore((e) => setWriteError(message(e)))
      .then(async (store) => {
        setRideFiles(store);
        setInterrupted(await findInterruptedRide(store));
      })
      .catch((e: unknown) => setError(message(e)));
  }, []);

  // First run opens the Welcome popup over Workouts, once, when the Library loads.
  const libraryLoaded = library !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on first load
  useEffect(() => {
    if (library) setOnboarding(initialOnboarding(library));
  }, [libraryLoaded]);

  // Keyed on the choice, so a restored backup or a changed choice shows at once.
  const theme = library?.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  const startSetup = async (lib: Library) => {
    await chooseWelcome(lib, "set-up");
    setOnboarding("setup");
    refresh();
  };

  const closePopup = async (lib: Library) => {
    setOnboarding(null);
    await closeOnboarding(lib);
    refresh();
  };

  const resume = () => {
    if (!rideFiles || !interrupted) return;
    const sim = createSimulation(interrupted.state.lastTs + 1000);
    const result = Ride.recover({
      file: rideFiles.file(interrupted.id, interrupted.lines),
      clock: sim.clock,
    });
    if (!result.ok) return setError(result.message);
    setInterrupted(null);
    setRiding({ kind: "recovered", ride: result.ride, sim });
  };

  const discard = async () => {
    if (!rideFiles || !interrupted) return;
    if (
      !(await askConfirm(
        "Discard the interrupted Ride? Its Ride File will be deleted and cannot be recovered.",
      ))
    )
      return;
    rideFiles.file(interrupted.id).clear();
    setInterrupted(null);
  };

  const close = () => {
    setRiding(null);
    if (rideFiles) void findInterruptedRide(rideFiles).then(setInterrupted);
  };

  useScrollToTop(`${screen}:${riding ? "ride" : ""}`);

  const viewRefreshKey = `${interrupted?.id ?? ""}:${dataVersion}`;
  return (
    <main className="app-main">
      <ConfirmHost />
      {error ? (
        <p role="alert">Browser storage is unavailable: {error}</p>
      ) : null}
      {writeError ? (
        <p role="alert">
          The Ride File could not be saved to browser storage: {writeError}
        </p>
      ) : null}
      {library && riding && detour.onDevices ? (
        <DevicesScreen
          devices={devices}
          known={known}
          onBack={() => setDetour(backFromDevices)}
        />
      ) : library && rideFiles && riding ? (
        <RideScreen
          source={riding}
          ftp={library.ftp}
          riderWeight={library.riderWeight}
          rideFiles={rideFiles}
          devices={devices}
          onOpenDevices={() => setDetour(openDevices)}
          spotify={spotify}
          musicSources={musicSources}
          onOpenSettings={() => {
            setRiding(null);
            setScreen("settings");
          }}
          onClose={close}
        />
      ) : library && screen === "settings" && help ? (
        <HelpScreen
          onBack={() => setHelp(false)}
          onOpen={(target) => {
            setHelp(false);
            setOpenConnections(target === "connections");
            setScreen(target === "connections" ? "settings" : target);
          }}
        />
      ) : library && screen === "settings" ? (
        <SettingsScreen
          connectionsOpen={openConnections}
          deviceSearch={devices}
          spotify={spotify}
          musicSources={musicSources}
          onOpenHelp={() => setHelp(true)}
          library={library}
          rideFiles={rideFiles}
          onChange={refresh}
          onBack={() => setScreen("workouts")}
          onRunSetup={() => setOnboarding("setup")}
          onDataChanged={() => {
            setDataVersion((n) => n + 1);
            setInterrupted(null);
            refresh();
          }}
        />
      ) : library ? (
        <div className="screen" key={screen}>
          {screen === "devices" && (
            <DevicesScreen devices={devices} known={known} />
          )}
          {screen === "workouts" && interrupted ? (
            <ResumeBanner
              interrupted={interrupted}
              onResume={resume}
              onDiscard={() => void discard()}
            />
          ) : null}
          {screen === "workouts" && (
            <WorkoutsScreen
              library={library}
              ftp={library.ftp}
              onChange={refresh}
              onOpenSettings={() => setScreen("settings")}
              onRide={(workout) =>
                setRiding({
                  kind: "new",
                  name: workout.name,
                  text: workout.text,
                })
              }
            />
          )}
          {rideFiles ? (
            <>
              {screen === "calendar" && (
                <CalendarView
                  rideFiles={rideFiles}
                  library={library}
                  refreshKey={viewRefreshKey}
                  startingForm={library.startingForm}
                  onOpenSettings={() => setScreen("settings")}
                  onStartRide={showWorkouts}
                  onRidePlan={(plan) =>
                    setRiding({ kind: "new", name: plan.name, text: plan.text })
                  }
                />
              )}
              {screen === "fitness" && (
                <FitnessView
                  library={library}
                  rideFiles={rideFiles}
                  refreshKey={viewRefreshKey}
                  startingForm={library.startingForm}
                  onStartRide={showWorkouts}
                />
              )}
            </>
          ) : null}
        </div>
      ) : error ? null : (
        <p>Loading…</p>
      )}
      {library && !riding && onboarding ? (
        <OnboardingDialog
          library={library}
          step={onboarding}
          onSetUp={() => void startSetup(library)}
          onClose={() => void closePopup(library)}
          onDone={() => {
            setOnboarding(null);
            refresh();
          }}
        />
      ) : null}
      {library && showsMenu({ riding: riding !== null }) ? (
        <BottomMenu
          current={screen}
          onSelect={(s) => {
            setHelp(false);
            setOpenConnections(false);
            setScreen(s);
          }}
        />
      ) : null}
    </main>
  );
}
