import { useEffect, useReducer, useState } from "react";
import { Library, Ride, findInterruptedRide, type InterruptedRide, type RideFileStore } from "@turbo/core";
import { formatClock } from "./format.js";
import { ConfirmHost, GamepadIndicator, askConfirm } from "./remoteNavigation.js";
import { CalendarView } from "./CalendarView.js";
import { FitnessView } from "./FitnessView.js";
import { SetupFlow } from "./SetupFlow.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { RideHistory } from "./RideHistory.js";
import { RideScreen, createSimulation, type RideScreenProps } from "./RideScreen.js";
import { indexedDbLibraryStore, indexedDbRideFileStore, requestPersistentStorage } from "./storage.js";
import { applyTheme } from "./theme.js";
import { WorkoutLibrary } from "./WorkoutLibrary.js";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const VIEW_LABELS = { history: "Ride history", calendar: "Calendar", fitness: "Fitness" } as const;

export function App() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [rideFiles, setRideFiles] = useState<RideFileStore | null>(null);
  const [interrupted, setInterrupted] = useState<InterruptedRide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [view, setView] = useState<"history" | "calendar" | "fitness">("history");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [rerunSetup, setRerunSetup] = useState(false);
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

  // Keyed on the choice, so a restored backup or a changed choice shows at once.
  const theme = library?.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  const resume = () => {
    if (!rideFiles || !interrupted) return;
    const sim = createSimulation(interrupted.state.lastTs + 1000);
    const result = Ride.recover({ file: rideFiles.file(interrupted.id, interrupted.lines), clock: sim.clock });
    if (!result.ok) return setError(result.message);
    setInterrupted(null);
    setRiding({ kind: "recovered", ride: result.ride, sim });
  };

  const discard = async () => {
    if (!rideFiles || !interrupted) return;
    if (!(await askConfirm("Discard the interrupted Ride? Its Ride File will be deleted and cannot be recovered."))) return;
    rideFiles.file(interrupted.id).clear();
    setInterrupted(null);
  };

  const close = () => {
    setRiding(null);
    if (rideFiles) void findInterruptedRide(rideFiles).then(setInterrupted);
  };

  const viewRefreshKey = `${interrupted?.id ?? ""}:${dataVersion}`;
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 1400, margin: "2rem auto", padding: "0 1rem" }}>
      <ConfirmHost />
      <GamepadIndicator />
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h1>Browser Turbo Controller</h1>
        {library && !riding && !settingsOpen && !library.needsSetup && !rerunSetup ? (
          <button type="button" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)} style={{ fontSize: 22 }}>
            ⚙
          </button>
        ) : null}
      </header>
      {error ? <p role="alert">Browser storage is unavailable: {error}</p> : null}
      {writeError ? <p role="alert">The Ride File could not be saved to browser storage: {writeError}</p> : null}
      {library && rideFiles && riding ? (
        <RideScreen source={riding} ftp={library.ftp} riderWeight={library.riderWeight} rideFiles={rideFiles} onClose={close} />
      ) : library && (library.needsSetup || rerunSetup) ? (
        <SetupFlow
          library={library}
          onDone={() => {
            setRerunSetup(false);
            refresh();
          }}
        />
      ) : library && settingsOpen ? (
        <SettingsScreen library={library} rideFiles={rideFiles} onChange={refresh} onBack={() => setSettingsOpen(false)} onRunSetup={() => setRerunSetup(true)} onDataChanged={() => { setDataVersion((n) => n + 1); setInterrupted(null); refresh(); }} />
      ) : library ? (
        <>
          {interrupted ? (
            <section role="alert" style={{ border: "1px solid #e0b252", background: "#fff8e6", borderRadius: 4, padding: "8px 12px", marginBottom: 12 }}>
              <p style={{ margin: "0 0 6px" }}>
                The Ride <b>{interrupted.state.name}</b> was interrupted at {formatClock(interrupted.state.workoutSeconds)} of
                Workout time. Resume it to carry on in the same Ride File; it comes back Paused and you pair the Turbo again
                first.
              </p>
              <button type="button" onClick={resume} disabled={!rideFiles}>
                Resume Ride
              </button>{" "}
              <button type="button" onClick={() => void discard()} style={{ color: "#c0392b" }}>
                Discard…
              </button>
            </section>
          ) : null}
          <WorkoutLibrary
            library={library}
            ftp={library.ftp}
            onChange={refresh}
            onRide={(workout) => setRiding({ kind: "new", name: workout.name, text: workout.text })}
          />
          {rideFiles ? (
            <>
              <nav aria-label="Finished Rides" style={{ display: "flex", gap: 8, margin: "12px 0" }}>
                {(["history", "calendar", "fitness"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} style={{ fontWeight: view === v ? 700 : 400 }}>
                    {VIEW_LABELS[v]}
                  </button>
                ))}
              </nav>
              {view === "history" && <RideHistory rideFiles={rideFiles} library={library} refreshKey={viewRefreshKey} />}
              {view === "calendar" && <CalendarView rideFiles={rideFiles} library={library} refreshKey={viewRefreshKey} startingForm={library.startingForm} onOpenSettings={() => setSettingsOpen(true)} />}
              {view === "fitness" && <FitnessView rideFiles={rideFiles} refreshKey={viewRefreshKey} startingForm={library.startingForm} />}
            </>
          ) : null}
        </>
      ) : error ? null : (
        <p>Loading…</p>
      )}
    </main>
  );
}
