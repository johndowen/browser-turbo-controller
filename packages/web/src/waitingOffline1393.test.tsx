import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const local: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "mine",
  name: "Local Spin",
  startedAt: new Date(2026, 11, 8, 18).getTime(),
  durationSeconds: 900,
  load: 20,
  plannedLoad: null,
  averagePower: 100,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
const render = () =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      initialRides={[local]}
      waitingIds={new Set(["mine"])}
    />,
  );

it("1393-S4 a Ride waiting offline still shows Waiting to upload with no network", () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("offline");
  };
  try {
    expect(render()).toContain("Waiting to upload");
  } finally {
    globalThis.fetch = realFetch;
  }
});

const renderWith = (ids: Set<string>) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      initialRides={[local]}
      waitingIds={ids}
    />,
  );

it("1950-S1 the Calendar says how many Rides wait and offers one Try again", () => {
  const two = renderWith(new Set(["mine", "other"]));
  expect(two).toContain(
    "2 Rides are waiting to upload. They are sent when you open or refresh the app, or press Try again.",
  );
  expect(two.split(">Try again</button>").length - 1).toBe(1);
  expect(renderWith(new Set(["mine"]))).toContain(
    "1 Ride is waiting to upload. It is sent when you open or refresh the app, or press Try again.",
  );
  const none = renderWith(new Set());
  expect(none).not.toContain("waiting to upload.");
  expect(none).not.toContain("Try again");
});

it("1952-S3 the Calendar says how many deletions wait and still offers one Try again", () => {
  const renderDeletions = (ids: Set<string>, deletions: number) =>
    renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={null}
        onOpenSettings={() => undefined}
        onStartRide={() => undefined}
        initialRides={[local]}
        waitingIds={ids}
        waitingDeletions={deletions}
      />,
    );
  const both = renderDeletions(new Set(["mine"]), 2);
  expect(both).toContain(
    "1 Ride is waiting to upload. It is sent when you open or refresh the app, or press Try again.",
  );
  expect(both).toContain(
    "2 deletions are waiting to reach your account. They are sent when you open or refresh the app, or press Try again.",
  );
  expect(both.split(">Try again</button>").length - 1).toBe(1);
  const one = renderDeletions(new Set(), 1);
  expect(one).toContain(
    "1 deletion is waiting to reach your account. It is sent when you open or refresh the app, or press Try again.",
  );
  expect(one.split(">Try again</button>").length - 1).toBe(1);
});
