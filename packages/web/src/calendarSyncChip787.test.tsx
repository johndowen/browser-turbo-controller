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

it("787-S5 each Calendar Ride card shows one chip for its sync state", () => {
  const states = new Map<string, RideSyncState>([
    ["mine", { kind: "refused", reason: "Bad Ride." }],
  ]);
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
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
