import type { RideSample } from "@turbo/core";
import { parseWorkout, planWorkout } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkoutGraph } from "./WorkoutGraph.js";

const render = (text: string) => {
  const parsed = parseWorkout(text, 170);
  if (!parsed.ok) throw new Error("expected a Workout");
  const plan = planWorkout(parsed.workout, 200);
  const percent = (plan.watts ?? []).map((w) => (w / 200) * 100);
  return renderToStaticMarkup(
    <WorkoutGraph plan={plan} percent={percent} ftp={200} />,
  );
};

describe("Workout graph with a Heart-rate Step", () => {
  it("draws a Heart-rate Step marked as heart rate at its starting power", () => {
    const html = render("-10m Z2 HR");
    expect(html).toContain('data-testid="wk-graph-heart-rate"');
    expect(html).toContain("Heart rate");
    const bars = (h: string) => h.match(/<path d="[^"]*"/)?.[0];
    expect(bars(html)).toBe(bars(render("-10m 65%")));
  });

  it("marks only the Heart-rate Step", () => {
    const html = render("-10m 65%\n-10m Z2 HR");
    expect(html.match(/wk-graph-heart-rate/g)?.length).toBe(1);
  });
});

describe("Workout graph heart-rate line", () => {
  const parsed = parseWorkout("-10m 65%", 170);
  if (!parsed.ok) throw new Error("expected a Workout");
  const plan = planWorkout(parsed.workout, 200);
  const percent = (plan.watts ?? []).map((w) => (w / 200) * 100);
  const sample = (second: number, heartRate: number | null): RideSample => ({
    ts: second * 1000,
    cadence: null,
    adjustment: 0,
    speed: null,
    distance: null,
    targetHeartRate: null,
    powerSet: null,
    workoutSecond: second,
    power: 130,
    target: 130,
    heartRate,
  });
  const draw = (heartRates: (number | null)[]) =>
    renderToStaticMarkup(
      <WorkoutGraph
        plan={plan}
        percent={percent}
        ftp={200}
        ride={{
          samples: heartRates.map((h, i) => sample(i, h)),
          playhead: heartRates.length,
        }}
      />,
    );

  it("draws a labelled heart-rate line with its own scale when a strap reads", () => {
    const html = draw([100, 110, 120]);
    expect(html).toContain('data-testid="wk-graph-heart-rate-line"');
    expect(html).toContain("Heart rate 80-120 bpm");
  });

  it("draws no heart-rate line and no legend without a strap", () => {
    const html = draw([null, null, null]);
    expect(html).not.toContain("wk-graph-heart-rate-line");
    expect(html).not.toContain("wk-graph-legend");
  });

  it("breaks the line at a gap in the heart-rate signal", () => {
    const html = draw([100, 110, null, null, 120, 125]);
    const d = html.match(/<path d="([^"]*)" class="wk-graph__heart-rate"/)?.[1];
    expect(d?.match(/M/g)?.length).toBe(2);
    expect(d?.match(/L/g)?.length).toBe(2);
  });
});
