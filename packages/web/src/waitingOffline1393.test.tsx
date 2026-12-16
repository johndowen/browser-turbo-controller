import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
  type RideSyncState,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";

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
      rideFiles={memoryRideFileStore()}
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

it("787-S5 each Calendar Ride card shows one chip for its sync state", () => {
  const states = new Map<string, RideSyncState>([
    ["mine", { kind: "refused", reason: "Bad Ride." }],
  ]);
  const html = renderToStaticMarkup(
    <CalendarView
      rideFiles={memoryRideFileStore()}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      initialRides={[local]}
      syncStates={states}
    />,
  );
  expect(html).toContain("Refused: Bad Ride.");
  expect(html).not.toContain("Waiting to upload");
});
