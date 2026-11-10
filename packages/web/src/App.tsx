import {
  type ConnectedDevices,
  connectedDevices,
  type DeviceKind,
  type DeviceSearch,
  deviceSearch,
  findInterruptedRide,
  type InterruptedRide,
  type KnownDevice,
  Library,
  logConnectedDevices,
  loggedBluetooth,
  loggedMemory,
  loggedSearch,
  Ride,
  type RideFileStore,
} from "@turbo/core";
import { useEffect, useReducer, useRef, useState } from "react";
import { BottomMenu } from "./BottomMenu.js";
import { btLog, logAdapter } from "./btLog.js";
import { CalendarView } from "./CalendarView.js";
import { DevicesScreen } from "./DevicesScreen.js";
import { FitnessView } from "./FitnessView.js";
import { formatClock } from "./format.js";
import { localStorageMemory } from "./knownDevices.js";
import { type Screen, showsMenu } from "./menu.js";
import { RideHistory } from "./RideHistory.js";
import {
  createSimulation,
  RideScreen,
  type RideScreenProps,
} from "./RideScreen.js";
import {
  askConfirm,
  ConfirmHost,
  GamepadIndicator,
} from "./remoteNavigation.js";
import { backFromDevices, openDevices, type RideDetour } from "./rideDetour.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { SetupFlow } from "./SetupFlow.js";
import { useScrollToTop } from "./scrollToTop.js";
import {
  indexedDbLibraryStore,
  indexedDbRideFileStore,
  requestPersistentStorage,
} from "./storage.js";
import { applyTheme } from "./theme.js";
import { WorkoutLibrary } from "./WorkoutLibrary.js";
import { webBluetoothPort } from "./webBluetooth.js";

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
  const [rerunSetup, setRerunSetup] = useState(false);
  // Owns the paired devices for the whole session, so leaving a Ride keeps them.
  const devices = useRef<ConnectedDevices>(connectedDevices()).current;
  const memory = useRef(
    btLog ? loggedMemory(localStorageMemory(), btLog) : localStorageMemory(),
  ).current;
  const known = (kind: DeviceKind): readonly KnownDevice[] => {
    try {
      return memory.list(kind);
    } catch {
      return [];
    }
  };
  const search = useRef<DeviceSearch>(
    (() => {
      const created = deviceSearch({
        memory,
        bluetooth: btLog
          ? loggedBluetooth(webBluetoothPort(), btLog, () => Date.now())
          : webBluetoothPort(),
        timer: {
          now: () => Date.now(),
          every: (ms, fn) => {
            const id = setInterval(fn, ms);
            return () => clearInterval(id);
          },
        },
        devices,
      });
      return btLog ? loggedSearch(created, btLog) : created;
    })(),
  ).current;
  useEffect(() => {
    if (!btLog) return;
    const stops = [logConnectedDevices(devices, btLog), logAdapter(btLog)];
    return () => {
      for (const stop of stops) stop();
    };
  }, [devices]);
  // Looks for Known devices from the moment the app opens, and again whenever
  // the Rider returns to the page.
  useEffect(() => {
    search.start();
    const back = () => {
      if (document.visibilityState === "visible") search.search();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      search.stop();
    };
  }, [search]);
  // Visiting Devices from the pre-Ride screen keeps the Workout, so Back returns to it.
  const [detour, setDetour] = useState<RideDetour<RideScreenProps["source"]>>({
    workout: null,
    onDevices: false,
  });
  const riding = detour.workout;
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

  // Keyed on the choice, so a restored backup or a changed choice shows at once.
  const theme = library?.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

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

  useScrollToTop(
    `${screen}:${riding ? "ride" : ""}:${rerunSetup}:${library?.needsSetup ?? ""}`,
  );

  const viewRefreshKey = `${interrupted?.id ?? ""}:${dataVersion}`;
  return (
    <main className="app-main">
      <ConfirmHost />
      <GamepadIndicator />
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
          search={search}
          known={known}
          runManual={search.manual}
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
          onClose={close}
        />
      ) : library && (library.needsSetup || rerunSetup) ? (
        <SetupFlow
          library={library}
          onDone={() => {
            setRerunSetup(false);
            refresh();
          }}
        />
      ) : library && screen === "settings" ? (
        <SettingsScreen
          library={library}
          rideFiles={rideFiles}
          onChange={refresh}
          onBack={showWorkouts}
          onRunSetup={() => setRerunSetup(true)}
          onDataChanged={() => {
            setDataVersion((n) => n + 1);
            setInterrupted(null);
            refresh();
          }}
        />
      ) : library ? (
        <>
          {interrupted ? (
            <section role="alert" className="app-interrupted">
              <p>
                The Ride <b>{interrupted.state.name}</b> was interrupted at{" "}
                {formatClock(interrupted.state.workoutSeconds)} of Workout time.
                Resume it to carry on in the same Ride File; it comes back
                Paused and the Turbo connects on its own or you pair it on the
                Devices tab first.
              </p>
              <button type="button" onClick={resume} disabled={!rideFiles}>
                Resume Ride
              </button>{" "}
              <button
                type="button"
                className="btn-danger"
                onClick={() => void discard()}
              >
                Discard…
              </button>
            </section>
          ) : null}
          <div className="screen" key={screen}>
            {screen === "devices" && (
              <DevicesScreen
                devices={devices}
                search={search}
                known={known}
                runManual={search.manual}
              />
            )}
            {screen === "workouts" && (
              <WorkoutLibrary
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
                {screen === "history" && (
                  <RideHistory
                    rideFiles={rideFiles}
                    library={library}
                    refreshKey={viewRefreshKey}
                    onStartRide={showWorkouts}
                  />
                )}
                {screen === "calendar" && (
                  <CalendarView
                    rideFiles={rideFiles}
                    library={library}
                    refreshKey={viewRefreshKey}
                    startingForm={library.startingForm}
                    onOpenSettings={() => setScreen("settings")}
                    onStartRide={showWorkouts}
                  />
                )}
                {screen === "fitness" && (
                  <FitnessView
                    rideFiles={rideFiles}
                    refreshKey={viewRefreshKey}
                    startingForm={library.startingForm}
                    onStartRide={showWorkouts}
                  />
                )}
              </>
            ) : null}
          </div>
        </>
      ) : error ? null : (
        <p>Loading…</p>
      )}
      {library &&
      showsMenu({
        riding: riding !== null,
        settingUp: library.needsSetup || rerunSetup,
      }) ? (
        <BottomMenu current={screen} onSelect={setScreen} />
      ) : null}
    </main>
  );
}
