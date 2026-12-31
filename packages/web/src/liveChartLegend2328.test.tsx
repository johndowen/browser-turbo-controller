import type { RideSample } from "@turbo/core";
import { parseWorkout, planWorkout } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import * as graph from "./WorkoutGraph.js";
import { WorkoutGraph } from "./WorkoutGraph.js";

const parsed = parseWorkout("-10m 65%", 170);
if (!parsed.ok) throw new Error("expected a Workout");
const plan = planWorkout(parsed.workout, 200);
const percent = (plan.watts ?? []).map((w) => (w / 200) * 100);
const sample = (second: number, withSensors: boolean): RideSample => ({
  ts: second * 1000,
  cadence: withSensors ? 90 : null,
  adjustment: 0,
  speed: null,
  distance: null,
  targetHeartRate: null,
  powerSet: null,
  workoutSecond: second,
  power: 130,
  target: 130,
  heartRate: withSensors ? 120 : null,
});
const draw = (withSensors: boolean, ftp: number | null = 200) =>
  renderToStaticMarkup(
    <WorkoutGraph
      plan={plan}
      percent={percent}
      ftp={ftp}
      fit={{ width: 600, height: 112 }}
      ride={{
        samples: [0, 1, 2].map((s) => sample(s, withSensors)),
        playhead: 3,
      }}
    />,
  );
const items = (html: string) => [
  ...html.matchAll(/<li[^>]*data-series="([^"]*)"[^>]*>([\s\S]*?)<\/li>/g),
];
const text = (s: string) => s.replace(/<[^>]*>/g, "");

it("2328-S1 the legend is a list beside the chart, one name per line with its colour key", () => {
  const html = draw(true);
  expect(html.match(/data-testid="wk-graph-legend"/g)?.length).toBe(1);
  const ul = html.indexOf('<ul data-testid="wk-graph-legend"');
  expect(ul).toBeGreaterThan(html.indexOf("</svg>"));
  const rows = items(html);
  expect(rows.map((m) => m[1])).toEqual([
    "power",
    "target",
    "hr",
    "cadence",
    "wbal",
  ]);
  expect(rows.map((m) => text(m[2] ?? ""))).toEqual([
    "Power",
    "Target",
    "HR (bpm)",
    "Cadence",
    "W′ bal",
  ]);
  for (const m of rows)
    expect(m[2]).toMatch(
      /^<span[^>]*class="wk-graph__key"[^>]*aria-hidden="true"|^<span[^>]*aria-hidden="true"[^>]*class="wk-graph__key"/,
    );
  const svg = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
  for (const t of ["HR (bpm)", "Cadence", "W′ bal", ">Power<", ">Target<"])
    expect(svg).not.toContain(t);
  expect(html).not.toContain("wk-graph-wbal-key");
});

it("2328-S2 without heart rate and cadence the legend has three rows, and none without FTP", () => {
  const rows = items(draw(false));
  expect(rows.map((m) => text(m[2] ?? ""))).toEqual([
    "Power",
    "Target",
    "W′ bal",
  ]);
  expect(rows.map((m) => m[1])).toEqual(["power", "target", "wbal"]);
  expect(draw(true, null)).not.toContain("wk-graph-legend");
});

const tipRows = [
  { id: "power", label: "Power" },
  { id: "target", label: "Target" },
  { id: "hr", label: "HR (bpm)" },
  { id: "cadence", label: "Cadence" },
  { id: "wbal", label: "W′ bal" },
];
const lines = (s: RideSample, balance: number | undefined) =>
  ("tipSeries" in graph ? graph.tipSeries(s, balance, tipRows) : []).map(
    (r) => `${r.id}|${r.label} ${r.value}`,
  );

it("2329-S1 the hover lists every series' value one per line with its name", () => {
  expect(lines(sample(1, true), 19.4)).toEqual([
    "power|Power 130 W",
    "target|Target 130 W",
    "hr|HR (bpm) 120 bpm",
    "cadence|Cadence 90 rpm",
    "wbal|W′ bal 19.4 kJ",
  ]);
});

it("2329-S3 a series with no value is left out of the hover", () => {
  expect(lines(sample(1, false), undefined)).toEqual([
    "power|Power 130 W",
    "target|Target 130 W",
  ]);
});
