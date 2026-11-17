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
