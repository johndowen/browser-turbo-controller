import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RemoteReadouts } from "./RemoteReadouts.js";

const readings = {
  power: 212,
  target: 225,
  heartRate: 141,
  cadence: 88,
  zone: "Z4",
};

describe("Remote readouts", () => {
  it("show power, the Target, heart rate and cadence", () => {
    const html = renderToStaticMarkup(<RemoteReadouts readings={readings} />);
    expect(html).toContain("212");
    expect(html).toContain("Target 225 W");
    expect(html).toContain("141");
    expect(html).toContain("88");
    expect(html).toContain("bpm");
    expect(html).toContain("rpm");
  });
  it("show a dash with no unit for a missing sensor, never zero", () => {
    const html = renderToStaticMarkup(
      <RemoteReadouts
        readings={{ ...readings, power: null, heartRate: null, cadence: null }}
      />,
    );
    expect(html).not.toContain(">0<");
    expect(html).not.toContain("bpm");
    expect(html).not.toContain("rpm");
    expect(html).toContain(">–<");
  });
  it("show dashes everywhere when there are no readings", () => {
    const html = renderToStaticMarkup(<RemoteReadouts readings={null} />);
    expect(html).toContain("Target –");
    expect(html).not.toContain("bpm");
  });
});
