import {
  type InterruptedRide,
  type Library,
  listRides,
  type RideFileStore,
  type RideSummary,
} from "@turbo/core";
import { useEffect, useState } from "react";
import { formatClock } from "./format.js";
import { checklist, type NextRide, nextRide, weekTotal } from "./homeState.js";
import { ScreenHeader } from "./ScreenHeader.js";
import { homeHintHidden } from "./welcomeFlow.js";
import "./home.css";

export interface HomeRide {
  readonly name: string;
  readonly text: string;
  /** Start the Ride on the simulated Turbo. */
  readonly simulated?: boolean;
}

interface Props {
  readonly library: Library;
  readonly rides: readonly RideSummary[];
  readonly turboUsed: boolean;
  readonly interrupted: InterruptedRide | null;
  readonly canResume: boolean;
  readonly onResume: () => void;
  readonly onDiscard: () => void;
  readonly onRide: (ride: HomeRide) => void;
  readonly onSetNumbers: () => void;
  /** The "?" button: reopen the Welcome popup. */
  readonly onOpenWelcome: () => void;
  readonly onboardingOpen: boolean;
  readonly today?: Date;
}

const NEXT_RIDE_HEADING: Record<NextRide["kind"], string> = {
  planned: "Today's plan",
  last: "Your last Workout",
  suggestion: "Suggested Ride",
};

const minutes = (seconds: number) => `${Math.round(seconds / 60)} min`;

/** Home: the Resume prompt, then a checklist for a new Rider or the next Ride for a returning one. */
export function HomeView(p: Props) {
  const items = checklist({
    profileSet: !p.library.needsSetup,
    turboUsed: p.turboUsed,
    rides: p.rides,
  });
  const next = nextRide(p.library, p.rides, p.today);
  const returning = p.rides.length > 0;
  const week = weekTotal(p.rides, p.today);
  const firstOpen = items.find((i) => !i.done && i.id !== "turbo")?.id;
  const checklistShowing = !(returning || next.kind === "planned");
  const hintHidden = homeHintHidden({
    popupOpen: p.onboardingOpen,
    checklistShowing,
    welcomed: !p.library.needsWelcome,
  });
  const cls = (id: string) => `btn${firstOpen === id ? " btn-primary" : ""}`;

  return (
    <section className="home">
      <ScreenHeader
        library={p.library}
        screen="home"
        title="Home"
        hintHidden={hintHidden}
        onHelp={p.onOpenWelcome}
      />
      {p.interrupted ? (
        <section role="alert" className="app-interrupted">
          <p>
            <b>{p.interrupted.state.name}</b> was interrupted at{" "}
            {formatClock(p.interrupted.state.workoutSeconds)}.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={p.onResume}
            disabled={!p.canResume}
          >
            Resume Ride
          </button>{" "}
          <button
            type="button"
            className="btn btn-danger"
            onClick={p.onDiscard}
          >
            Discard…
          </button>
        </section>
      ) : null}
      {checklistShowing ? null : (
        <>
          <div className="card home-next">
            <h3>{NEXT_RIDE_HEADING[next.kind]}</h3>
            <p>{next.name}</p>
            <button
              type="button"
              className={p.interrupted ? "btn" : "btn btn-primary"}
              onClick={() => p.onRide(next)}
            >
              Ride
            </button>
          </div>
          <div className="card home-week">
            <h3>This week</h3>
            <p>
              {week.rideCount} {week.rideCount === 1 ? "Ride" : "Rides"} ·{" "}
              {minutes(week.durationSeconds)} · Load {Math.round(week.load)}
            </p>
          </div>
          {p.library.needsSetup ? (
            <button type="button" className="btn" onClick={p.onSetNumbers}>
              Finish setup
            </button>
          ) : null}
        </>
      )}
      {checklistShowing ? (
        <ol className="card home-checklist" aria-label="Getting started">
          <li data-done={items[0]?.done}>
            <span aria-hidden="true">{items[0]?.done ? "✓" : "○"}</span>{" "}
            <span>{items[0]?.done ? "Numbers set" : items[0]?.label}</span>{" "}
            {items[0]?.done ? null : (
              <button
                type="button"
                className={cls("numbers")}
                onClick={p.onSetNumbers}
              >
                Set numbers
              </button>
            )}
          </li>
          <li data-done={items[1]?.done}>
            <span aria-hidden="true">{items[1]?.done ? "✓" : "○"}</span>{" "}
            <span>A Turbo is paired when a Ride is started.</span>
          </li>
          <li data-done={items[2]?.done}>
            <span aria-hidden="true">{items[2]?.done ? "✓" : "○"}</span>{" "}
            <span>{items[2]?.label}</span>{" "}
            <button
              type="button"
              className={cls("ride")}
              onClick={() => p.onRide(next)}
            >
              Ride {next.name}
            </button>
          </li>
        </ol>
      ) : null}
    </section>
  );
}

/** Loads the Rides, then shows Home. */
export function HomeScreen(
  p: Omit<Props, "rides"> & { rideFiles: RideFileStore; refreshKey: unknown },
) {
  const [rides, setRides] = useState<RideSummary[] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey reloads after Rides change
  useEffect(() => {
    void listRides(p.rideFiles).then(setRides, () => setRides([]));
  }, [p.rideFiles, p.refreshKey]);
  if (!rides) return null;
  return <HomeView {...p} rides={rides} />;
}
