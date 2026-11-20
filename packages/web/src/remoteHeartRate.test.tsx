import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RemoteReadouts } from "./RemoteReadouts.js";

const readings = {
  power: 143,
  target: 143,
  heartRate: 138,
  cadence: 90,
  zone: "Z2",
};

const view = (state: "settling" | "holding" | "limit" | "lost" | "none") =>
  renderToStaticMarkup(
    <RemoteReadouts
      readings={readings}
      hold={{
        targetHeartRate: 140,
        state,
        ceilingWatts: state === "limit" ? 390 : null,
      }}
    />,
  );

describe("Remote readouts during a Heart-rate Step", () => {
  it("show heart rate against the target heart rate as the largest reading, with power secondary", () => {
    const html = view("holding");
    expect(html).toContain('aria-label="Heart rate"');
    expect(html).toContain("Target 140 bpm");
    expect(html).not.toContain("Target 143 W");
    expect(html.indexOf("138")).toBeLessThan(html.indexOf("143"));
    expect(html).toContain("Power");
  });
  it("say the time left while settling", () => {
    const html = renderToStaticMarkup(
      <RemoteReadouts
        readings={readings}
        hold={{
          targetHeartRate: 140,
          state: "settling",
          ceilingWatts: null,
          settleSeconds: 42,
        }}
      />,
    );
    expect(html).toContain("Settling · 0:42");
  });
  it("say the state of the hold in words", () => {
    expect(view("settling")).toContain("Settling");
    expect(view("holding")).toContain("Holding your heart rate");
    expect(view("limit")).toContain(
      "Heart rate is below target at 120% of FTP (390 W)",
    );
    expect(view("lost")).toContain("Heart rate is lost");
    expect(view("none")).toContain("starting power");
  });
});
