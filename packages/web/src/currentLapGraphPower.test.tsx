import { parseWorkout, planWorkout, type RideSample } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkoutGraph } from "./WorkoutGraph.js";

const sample = (second: number, power: number): RideSample => ({
  ts: second * 1000,
  workoutSecond: second,
  power,
  heartRate: null,
  cadence: null,
  target: 130,
  adjustment: 0,
  speed: null,
  distance: null,
  targetHeartRate: null,
  powerSet: null,
});

const render = (text: string, powers: number[]) => {
  const parsed = parseWorkout(text, 170);
  if (!parsed.ok) throw new Error("expected a Workout");
  const plan = planWorkout(parsed.workout, 200);
  const percent = (plan.watts ?? []).map((w) => (w / 200) * 100);
  return renderToStaticMarkup(
    <WorkoutGraph
      plan={plan}
      percent={percent}
      ftp={200}
      ride={{
        samples: powers.map((p, i) => sample(i, p)),
        playhead: powers.length,
      }}
      compact
    />,
  );
};

describe("Current Lap graph power", () => {
  it("shows a watt scale with labelled gridlines", () => {
    const html = render("-10m 65%", []);
    expect(html).toContain('data-testid="wk-graph-watt-scale"');
    expect(html).toMatch(/>100</);
    expect(html).toMatch(/>200</);
    expect(html).toContain("FTP 200 W");
  });

  it("labels the live end of the power line with its watts during a power Step", () => {
    expect(render("-10m 65%", [120, 231])).toContain(">231 W<");
  });

  it("labels the live power during a Heart-rate Step", () => {
    expect(render("-10m Z2 HR", [120, 140])).toContain(">140 W<");
  });

  it("shows no live power label before any power is recorded", () => {
    expect(render("-10m 65%", [])).not.toContain("wk-graph-live-power");
  });
});
