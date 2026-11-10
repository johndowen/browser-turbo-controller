import {
  findInterruptedRide,
  type InterruptedRide,
  Library,
  Ride,
  type RideFileStore,
} from "@turbo/core";
import { useEffect, useReducer, useState } from "react";
import { BottomMenu } from "./BottomMenu.js";
import { CalendarView } from "./CalendarView.js";
import { askConfirm, ConfirmHost } from "./confirm.js";
import { FitnessView } from "./FitnessView.js";
import { HelpScreen } from "./HelpScreen.js";
import { HomeScreen } from "./HomeScreen.js";
import { type Screen, showsMenu } from "./menu.js";
import { OnboardingDialog } from "./OnboardingDialog.js";
import {
  createSimulation,
  RideScreen,
  type RideScreenProps,
} from "./RideScreen.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { useScrollToTop } from "./scrollToTop.js";
import {
  indexedDbLibraryStore,
  indexedDbRideFileStore,
  requestPersistentStorage,
} from "./storage.js";
import { applyTheme } from "./theme.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";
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
  const [screen, setScreen] = useState<Screen>("home");
  const showWorkouts = () => setScreen("workouts");
  const [turboUsed, setTurboUsed] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [help, setHelp] = useState(false);
  const [openConnections, setOpenConnections] = useState(false);
  const [onboarding, setOnboarding] = useState<OnboardingStep | null>(null);
  const [riding, setRiding] = useState<RideScreenProps["source"] | null>(null);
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

  // First run opens the Welcome popup over Home, once, when the Library loads.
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
      {library && rideFiles && riding ? (
        <RideScreen
          source={riding}
          ftp={library.ftp}
          riderWeight={library.riderWeight}
          rideFiles={rideFiles}
          onClose={close}
          onTurboPaired={() => setTurboUsed(true)}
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
          onOpenHelp={() => setHelp(true)}
          library={library}
          rideFiles={rideFiles}
          onChange={refresh}
          onBack={() => setScreen("home")}
          onRunSetup={() => setOnboarding("setup")}
          onDataChanged={() => {
            setDataVersion((n) => n + 1);
            setInterrupted(null);
            refresh();
          }}
        />
      ) : library ? (
        <div className="screen" key={screen}>
          {screen === "home" && rideFiles && (
            <HomeScreen
              library={library}
              rideFiles={rideFiles}
              refreshKey={viewRefreshKey}
              turboUsed={turboUsed}
              interrupted={interrupted}
              canResume={rideFiles !== null}
              onResume={resume}
              onDiscard={() => void discard()}
              onSetNumbers={() => setOnboarding("setup")}
              onOpenWelcome={() => setOnboarding("welcome")}
              onboardingOpen={onboarding !== null}
              onRide={(ride) => setRiding({ kind: "new", ...ride })}
            />
          )}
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
