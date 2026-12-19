import { simulatedHeartRateStrap, simulatedTurbo } from "@turbo/core";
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

describe("1504 pair from the Pre-Ride screen", () => {
  it("1504-S1 an unconnected Turbo offers Reconnect to the latest known one, a connected strap offers none, a new meter offers Pair", () => {
    const strap = simulatedHeartRateStrap();
    Object.defineProperty(strap, "name", { value: "HRM-Pro" });
    const out = html({
      realStrap: strap,
      known: (kind) =>
        kind === "turbo"
          ? [
              { id: "a", name: "KICKR", lastUsed: 1 },
              { id: "b", name: "Neo", lastUsed: 5 },
            ]
          : [],
      onPair: async () => ({ ok: false, message: "no browser" }),
    });
    const rows = out
      .split('<li class="preride-device">')
      .slice(1)
      .map((r) => r.split("</li>")[0] ?? "");
    expect(rows).toHaveLength(3);
    const texts = (row: string) =>
      [...row.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((m) =>
        (m[1] ?? "").replace(/<[^>]*>/g, ""),
      );
    expect(texts(rows[0] ?? "")).toEqual(["Reconnect Neo"]);
    expect(texts(rows[1] ?? "")).toEqual([]);
    expect(rows[1]).toContain("Connected: HRM-Pro");
    expect(texts(rows[2] ?? "")).toEqual(["Pair"]);
    expect(out).toContain("Open Devices");
    expect(out).toContain("Use simulated Turbo");
  });
});
