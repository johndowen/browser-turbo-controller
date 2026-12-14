import {
  encodeRemoteStatus,
  memoryRideFileStore,
  parseRemoteMessage,
  Ride,
  remoteStatus,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ControlBar, type ControlBarProps } from "./ControlBar.js";
import { mainAction } from "./RemotePage.js";
import { createSimulation } from "./RideScreen.js";

const BAR: ControlBarProps = {
  dock: "bottom",
  onDock: () => undefined,
  paused: true,
  over: false,
  intensity: 100,
  lowerDisabled: false,
  raiseDisabled: false,
  onToggle: () => undefined,
  onLower: () => undefined,
  onRaise: () => undefined,
  onSkip: () => undefined,
  onLap: () => undefined,
  onFinish: () => undefined,
  onDiscard: () => undefined,
};
const primary = (p: Partial<ControlBarProps>) =>
  renderToStaticMarkup(<ControlBar {...BAR} {...p} />).match(
    /control-bar__primary[\s\S]*?<\/button>/,
  )?.[0] ?? "";

function openRide() {
  const sim = createSimulation();
  const r = Ride.start({
    name: "Test",
    text: "Warmup\n- 5m 50%",
    ftp: 200,
    riderWeight: 75,
    turbo: sim.turbo,
    heartRateStrap: sim.strap,
    powerMeter: null,
    clock: sim.clock,
    file: memoryRideFileStore().file("ride"),
  });
  if (!r.ok) throw new Error(r.message);
  return r.ride;
}
const phoneSees = (ride: Ride) => {
  const m = parseRemoteMessage(encodeRemoteStatus(remoteStatus(ride)));
  if (m.kind !== "status" || !m.status.ride) throw new Error("no status");
  return m.status.ride;
};

it("1332-S1 a Ride not yet pedalled shows Start on both screens and Resume once paused", () => {
  const ride = openRide();
  expect(ride.state.phase).toBe("waiting");
  const lines = ride.state.pauses.length;
  expect(primary({ paused: true, waiting: true })).toContain(">Start<");
  expect(primary({ paused: true, waiting: true })).not.toContain("Resume");
  expect(primary({ paused: false })).toContain(">Pause<");
  expect(primary({ paused: true })).toContain(">Resume<");
  const pressed = ride.resume();
  expect(pressed.ok).toBe(false);
  expect(JSON.stringify(pressed)).toContain(
    "The Ride starts when you start pedalling.",
  );
  expect(ride.state.phase).toBe("waiting");
  expect(ride.state.pauses.length).toBe(lines);
  const waiting = phoneSees(ride);
  expect(waiting.paused).toBe(true);
  expect(mainAction(waiting)).toEqual({
    label: "Start",
    command: "resume",
    paused: true,
  });
  expect(mainAction({ ...waiting, waiting: false }).label).toBe("Resume");
  const { waiting: _w, ...old } = waiting;
  expect(mainAction(old).label).toBe("Resume");
  expect(mainAction({ ...waiting, paused: false, waiting: false })).toEqual({
    label: "Pause",
    command: "pause",
    paused: false,
  });
});
