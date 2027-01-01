import "fake-indexeddb/auto";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { startBlocker } from "./PreRide.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const noop = () => undefined;

it("1119-S5 the device's Plans still show on the planning screen without an account", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  await lib.planWorkout("2030-01-15", "Device Tempo", "-10m 75%");
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={lib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={noop}
      onStartRide={noop}
      today="2030-01-07"
      initialRides={[]}
    />,
  );
  expect(html).toContain("Device Tempo");
  expect(startBlocker(null, true)).toBeNull();
});
