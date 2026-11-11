import { simulatedTurbo } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PreRide, type PreRideProps } from "./PreRide.js";
import { createSimulation } from "./RideScreen.js";
import { backFromDevices, openDevices } from "./rideDetour.js";

const props = (over: Partial<PreRideProps> = {}): PreRideProps => ({
  name: "Sweet spot",
  text: "10m 50%",
  ftp: 200,
  sim: createSimulation(0),
  realTurbo: null,
  realStrap: null,
  powerMeter: null,
  useSimulated: false,
  deviceState: (kind) => {
    const device = {
      turbo: over.realTurbo,
      strap: over.realStrap,
      meter: over.powerMeter,
    }[kind];
    return device ? (device.connected ? "connected" : "dropped") : "none";
  },
  speed: 1,
  message: null,
  onBack: () => undefined,
  onOpenDevices: () => undefined,
  onUseSimulated: () => undefined,
  onStart: () => undefined,
  onSpeed: () => undefined,
  onSkip: () => undefined,
  onDevice: () => undefined,
  ...over,
});
const html = (over?: Partial<PreRideProps>) =>
  renderToStaticMarkup(<PreRide {...props(over)} />);

describe("pre-Ride summary", () => {
  it("has no pairing controls and links to Devices when devices are missing", () => {
    const out = html();
    expect(out).not.toMatch(/>Pair|Unpair/);
    expect(out).toContain("Open Devices");
    expect(out).toContain("Not connected");
  });

  it("blocks Start Ride without a Turbo and allows it with a connected or simulated Turbo", () => {
    expect(html()).toMatch(
      /<button[^>]*disabled[^>]*>(<svg.*?<\/svg>)?Start Ride/s,
    );
    expect(html({ realTurbo: simulatedTurbo() })).not.toMatch(
      /disabled=""[^>]*aria-describedby/,
    );
    expect(html({ useSimulated: true })).not.toMatch(
      /disabled=""[^>]*aria-describedby/,
    );
  });
});

describe("device status", () => {
  it("shows a dropped device as Dropped, and wording for the other states", () => {
    const turbo = simulatedTurbo();
    turbo.drop();
    const out = html({ realTurbo: turbo });
    expect(out).toContain('data-status="Dropped"');
    expect(html({ useSimulated: true })).toContain("Simulated");
    expect(html({ realTurbo: simulatedTurbo() })).toContain("Connected");
    expect(html()).toContain("Not connected");
  });
});

describe("returning from Devices", () => {
  it("lands on the same Workout's pre-Ride screen", () => {
    const workout = { name: "Sweet spot", text: "10m 50%" };
    const back = backFromDevices(openDevices({ workout, onDevices: false }));
    expect(back.onDevices).toBe(false);
    expect(back.workout).toBe(workout);
  });
});
