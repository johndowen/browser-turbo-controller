import type { RideSample } from "@turbo/core";
import { parseWorkout, planWorkout } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WorkoutGraph } from "./WorkoutGraph.js";

const parsed = parseWorkout("-10m 65%", 170);
if (!parsed.ok) throw new Error("expected a Workout");
const plan = planWorkout(parsed.workout, 250);
const percent = (plan.watts ?? []).map((w) => (w / 250) * 100);
const sample = (
  second: number,
  power: number,
  cadence: number | null,
): RideSample => ({
  ts: second * 1000,
  cadence,
  adjustment: 0,
  speed: null,
  distance: null,
  targetHeartRate: null,
  powerSet: null,
  workoutSecond: second,
  power,
  target: power,
  heartRate: null,
});
const legendSamples = (heartRate: number | null, cadence: number | null) =>
  [0, 1, 2].map((second) => ({
    ...sample(second, 150, cadence),
    heartRate,
  }));
const drawLegend = (samples: RideSample[]) =>
  renderToStaticMarkup(
    <WorkoutGraph
      plan={plan}
      percent={percent}
      ftp={250}
      fit={{ width: 600, height: 144 }}
      ride={{ samples, playhead: 3 }}
    />,
  );
const legendItems = (html: string) =>
  [
    ...(
      html.match(/<ul data-testid="wk-graph-legend"[^>]*>.*?<\/ul>/)?.[0] ?? ""
    ).matchAll(/<li class="([^"]*)">([^<]*)<\/li>/g),
  ].map((m) => [m[1], m[2]]);

it("1540-S1 the legend is a list beside the svg, which is narrower by the legend", () => {
  const html = drawLegend(legendSamples(120, 90));
  expect(html).toContain('viewBox="0 0 488 144"');
  expect(html.match(/<ul data-testid="wk-graph-legend"/g)?.length).toBe(1);
  expect(html.indexOf("<ul")).toBeGreaterThan(html.indexOf("</svg>"));
  expect(legendItems(html)).toEqual([
    ["wk-graph__legend-power", "Power"],
    ["wk-graph__legend-target", "Target"],
    ["wk-graph__legend-hr", "HR (bpm)"],
    ["wk-graph__legend-cadence", "Cadence"],
    ["wk-graph__legend-wbal", "W′ bal"],
  ]);
  const inside = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
  for (const name of ["Power", "Target", "HR (bpm)", "Cadence", "W′ bal"])
    expect(inside).not.toContain(name);
});

it("1540-S2 the legend leaves out heart rate and cadence without those signals", () => {
  const html = drawLegend(legendSamples(null, null));
  expect(html).not.toContain("wk-graph-heart-rate-line");
  expect(html.match(/<ul data-testid="wk-graph-legend"/g)?.length).toBe(1);
  expect(legendItems(html).map((i) => i[1])).toEqual([
    "Power",
    "Target",
    "W′ bal",
  ]);
});
