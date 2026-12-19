import { readFileSync } from "node:fs";
import type { RideSample } from "@turbo/core";
import {
  Library,
  memoryLibraryStore,
  parseWorkout,
  planWorkout,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";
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
const draw = (samples: RideSample[], wPrime?: number) =>
  renderToStaticMarkup(
    <WorkoutGraph
      plan={plan}
      percent={percent}
      ftp={250}
      {...(wPrime === undefined ? {} : { wPrime })}
      ride={{ samples, playhead: samples.length }}
    />,
  );
const pathOf = (html: string, cls: string) =>
  html.match(new RegExp(`<path d="([^"]*)" class="${cls}"`))?.[1] ?? "";
const ys = (d: string) =>
  [...d.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
const deficitKj = (y: number, wPrime: number) => ((y - 8) / 172) * wPrime;

it("1043-S1 draws a cadence line with its own colour and key entry, with gaps where there is no cadence", () => {
  const html = draw([
    sample(0, 150, 90),
    sample(1, 150, 91),
    sample(2, 150, null),
    sample(3, 150, 92),
  ]);
  const d = pathOf(html, "wk-graph__cadence");
  expect(d.match(/M/g)?.length).toBe(2);
  expect(html).toContain('data-testid="wk-graph-cadence-line"');
  expect(html).toContain("Cadence");
  const css = readFileSync(new URL("./workouts.css", import.meta.url), "utf8");
  expect(css).toMatch(/\.wk-graph__cadence\s*\{[^}]*stroke:/);
  expect(draw([sample(0, 150, null), sample(1, 150, null)])).not.toContain(
    "wk-graph__cadence",
  );
});

it("1043-S2 W′ balance ends 6.0 kJ below full after 60 s at 350 W and recovers below FTP", () => {
  const hard = Array.from({ length: 60 }, (_, i) => sample(i, 350, 90));
  const d = pathOf(draw(hard, 20), "wk-graph__wbal");
  const last = ys(d).at(-1) ?? 0;
  expect(Math.abs(deficitKj(last, 20) - 6)).toBeLessThan(0.2);
  expect(draw(hard, 20)).toContain("W′ bal");
  const rest = [
    ...hard,
    ...Array.from({ length: 60 }, (_, i) => sample(60 + i, 100, 90)),
  ];
  const after = ys(pathOf(draw(rest, 20), "wk-graph__wbal")).at(-1) ?? 0;
  expect(deficitKj(after, 20)).toBeLessThan(6);
  expect(deficitKj(after, 20)).toBeGreaterThan(0);
});

it("1043-S3 W′ shows 20.0 kJ by default in Settings, can be changed, and the chart uses it", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = () =>
    renderToStaticMarkup(
      <SettingsScreen
        library={library}
        commands={null}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
      />,
    );
  expect(html()).toContain("W′");
  expect(html()).toContain('value="20.0"');
  expect(library.wPrime).toBe(20);
  const saved = await library.setRider(
    { ftp: "250", wPrime: "30" },
    "2026-12-07",
  );
  expect(saved.ok).toBe(true);
  expect(library.wPrime).toBe(30);
  const hard = Array.from({ length: 60 }, (_, i) => sample(i, 350, 90));
  const last = ys(pathOf(draw(hard, library.wPrime), "wk-graph__wbal")).at(-1);
  expect(Math.abs(deficitKj(last ?? 0, 30) - 6)).toBeLessThan(0.2);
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
