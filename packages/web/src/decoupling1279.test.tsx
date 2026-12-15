import type { FitnessDay } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const day = (n: number): FitnessDay => ({
  date: `2030-01-${String(n).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form: 0,
});
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const render = (
  limits?: { band: "Z4" | "Z5" | "Z6"; seconds: number | null }[],
) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: 20 }, (_, i) => day(i + 1))}
        error={null}
        onStartRide={() => {}}
        decouplingLimits={limits}
      />,
    ),
  );

describe("1279 Fitness decoupling card", () => {
  it("1279-S3 shows each band's limit or not enough data yet", () => {
    const t = render([
      { band: "Z4", seconds: 720 },
      { band: "Z5", seconds: 270 },
      { band: "Z6", seconds: null },
    ]);
    expect(t).toContain("Threshold (Z4) 12m");
    expect(t).toContain("VO2max (Z5) 4m30s");
    expect(t).toContain("Anaerobic (Z6) not enough data yet");
    const none = render();
    expect(none.match(/not enough data yet/g)).toHaveLength(3);
  });

  it("1402-S2 signed out with too few qualifying efforts shows not enough data yet for Z4, Z5 and Z6", () => {
    const t = render([
      { band: "Z4", seconds: null },
      { band: "Z5", seconds: null },
      { band: "Z6", seconds: null },
    ]);
    expect(t).toContain("Threshold (Z4) not enough data yet");
    expect(t).toContain("VO2max (Z5) not enough data yet");
    expect(t).toContain("Anaerobic (Z6) not enough data yet");
  });
});
