import { ZONES } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { heartRateScale } from "./dial.js";
import { heartRateDialZone } from "./heartRateZone.js";
import { remoteReadoutColour } from "./RemoteReadouts.js";
import { PowerDial } from "./RideReadouts.js";

describe("dial Zone pill during a Heart-rate Step", () => {
  it("with a Threshold Heart Rate of 167, 153 bpm shows Z3 HR in the Zone colour", () => {
    const zone = heartRateDialZone(153, 167);
    expect(zone).toEqual({ id: "Z3", name: "HR", colour: ZONES[2]?.colour });
    const html = renderToStaticMarkup(
      <PowerDial
        power={231}
        target={null}
        finished={false}
        zone={zone}
        heartRate={{ bpm: 153, target: 158, scale: heartRateScale(167, 158) }}
      />,
    );
    expect(html).toContain("Z3 HR");
    expect(html).not.toContain("Endurance");
  });
  it("shows no pill with no Threshold Heart Rate", () => {
    expect(heartRateDialZone(153, null)).toBeNull();
  });
  it("shows no pill with no heart-rate reading", () => {
    expect(heartRateDialZone(null, 167)).toBeNull();
  });
  it("keeps the power Zone pill during a power Step", () => {
    const html = renderToStaticMarkup(
      <PowerDial
        power={150}
        target={150}
        finished={false}
        zone={ZONES[1] ?? null}
      />,
    );
    expect(html).toContain("Z2 Endurance");
  });
});

describe("Remote readout colour", () => {
  it("uses the Zone colour during a Heart-rate Step", () => {
    expect(
      remoteReadoutColour({
        power: 143,
        target: null,
        heartRate: 153,
        cadence: 90,
        zone: "Z3",
      }),
    ).toBe(ZONES[2]?.colour);
  });
});
