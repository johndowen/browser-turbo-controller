import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const ride: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "just",
  name: "Evening",
  startedAt: new Date(2026, 10, 9, 18).getTime(),
  durationSeconds: 1800,
  load: 42,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
const calendar = (justFinishedId?: string) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today="2026-11-09"
      initialRides={[ride, { ...ride, id: "old", name: "Old" }]}
      justFinishedId={justFinishedId}
    />,
  );

function finishedScreen(onFinished?: (id: string) => void) {
  vi.stubGlobal("document", {
    visibilityState: "visible",
    hasFocus: () => true,
  });
  const sim = createSimulation();
  const started = Ride.start({
    name: "Test",
    text: "Warmup\n- 5m 50%",
    ftp: 200,
    riderWeight: 75,
    turbo: sim.turbo,
    heartRateStrap: sim.strap,
    powerMeter: null,
    clock: sim.clock,
    file: memoryRideFileStore().file("r"),
  });
  if (!started.ok) throw new Error(started.message);
  started.ride.pause();
  const html = renderToStaticMarkup(
    <RideScreen
      source={{ kind: "recovered", ride: started.ride, sim }}
      ftp={200}
      riderWeight={75}
      rideFiles={memoryRideFileStore()}
      devices={fresh()}
      onOpenDevices={() => undefined}
      onClose={() => undefined}
      {...(onFinished ? { onFinished } : {})}
    />,
  );
  vi.unstubAllGlobals();
  return { html, ride: started.ride };
}

it("1044-S1 the Calendar marks the finished Ride's card as Just finished, and no other card", () => {
  const html = calendar("just");
  expect(html.match(/Just finished/g)?.length).toBe(1);
  const mark = html.indexOf("Just finished");
  expect(html.lastIndexOf("Evening", mark)).toBeGreaterThan(
    html.lastIndexOf("Old", mark),
  );
  expect(calendar()).not.toContain("Just finished");
});

it("1044-S2 the finished Ride's card shows duration and Load, and the Ride screen takes an onFinished hand-off instead of a Ride saved panel", () => {
  const html = calendar("just");
  const card = html.slice(html.indexOf("Just finished"));
  expect(card).toContain("<dd>30m</dd>");
  expect(card).toMatch(/Load<\/dt><dd>42/);
  expect(finishedScreen(() => undefined).html).not.toContain("Ride saved");
  expect(finishedScreen().html).not.toContain("Ride saved");
});
