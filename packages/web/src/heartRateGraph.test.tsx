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

  it("labels the heart-rate line HR (bpm) when a strap reads", () => {
    const html = draw([100, 110, 120]);
    expect(html).toContain('data-testid="wk-graph-heart-rate-line"');
    expect(html).toContain("HR (bpm)");
  });

  const hrYs = (html: string) =>
    [
      ...(
        html.match(/<path d="([^"]*)" class="wk-graph__heart-rate"/)?.[1] ?? ""
      ).matchAll(/[ML][\d.]+ ([\d.]+)/g),
    ].map((m) => Number(m[1]));
  const powerY = (html: string) =>
    Number(
      html
        .match(/<path d="([^"]*)" class="wk-graph__power"/)?.[1]
        ?.match(/[ML][\d.]+ ([\d.]+)/)?.[1],
    );

  it("draws 140 bpm below 179 W and 90 bpm lower still (same height as watts)", () => {
    const html = renderToStaticMarkup(
      <WorkoutGraph
        plan={plan}
        percent={percent}
        ftp={276}
        ride={{
          samples: [90, 140].map((h, i) => ({ ...sample(i, h), power: 179 })),
          playhead: 2,
        }}
      />,
    );
    const [low = 0, high = 0] = hrYs(html);
    expect(high).toBeGreaterThan(powerY(html));
    expect(low).toBeGreaterThan(high);
  });

  it("draws N bpm at the height of N watts", () => {
    const html = draw([150, 150]);
    const same = renderToStaticMarkup(
      <WorkoutGraph
        plan={plan}
        percent={percent}
        ftp={200}
        ride={{
          samples: [0, 1].map((i) => ({ ...sample(i, 150), power: 150 })),
          playhead: 2,
        }}
      />,
    );
    expect(hrYs(same)[0]).toBe(powerY(same));
    expect(hrYs(html)).toHaveLength(2);
  });

  it("grows the scale so a high heart rate is not clipped", () => {
    const html = draw([100, 300]);
    const ys = hrYs(html);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(8);
    expect(ys[1] ?? 0).toBeLessThan(ys[0] ?? 0);
  });

  it("keeps a flat heart rate flat", () => {
    const ys = hrYs(draw([120, 120, 120, 120]));
    expect(new Set(ys).size).toBe(1);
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

describe("1509 Ride chart legend", () => {
  const parsed = parseWorkout("-10m 65%", 170);
  if (!parsed.ok) throw new Error("expected a Workout");
  const plan = planWorkout(parsed.workout, 200);
  const percent = (plan.watts ?? []).map((w) => (w / 200) * 100);
  const sample = (
    second: number,
    heartRate: number | null,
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
    power: 130,
    target: 130,
    heartRate,
  });
  const draw = (heartRate: number | null, cadence: number | null) =>
    renderToStaticMarkup(
      <WorkoutGraph
        plan={plan}
        percent={percent}
        ftp={200}
        ride={{
          samples: [0, 1, 2].map((i) => sample(i, heartRate, cadence)),
          playhead: 3,
        }}
      />,
    );

  it("1509-S1 the legend is a list above the chart with a colour key per name", () => {
    const html = draw(140, 90);
    const lists = html.match(/<ul\b[^>]*>/g) ?? [];
    expect(lists.length).toBe(1);
    expect(lists[0]).toContain('class="wk-graph__key"');
    expect(lists[0]).toContain('data-testid="wk-graph-legend"');
    expect(html.indexOf("<ul")).toBeLessThan(html.indexOf("<svg"));
    const items = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(
      (m) => m[1] ?? "",
    );
    expect(items.map((i) => i.replace(/<[^>]*>/g, ""))).toEqual([
      "Power",
      "Target",
      "HR (bpm)",
      "Cadence",
      "W′ bal",
    ]);
    ["power", "target", "hr", "cadence", "wbal"].forEach((key, n) => {
      const span = items[n]?.match(/<span\b[^>]*>/)?.[0] ?? "";
      expect(span).toContain('aria-hidden="true"');
      expect(span).toContain(
        `class="wk-graph__swatch wk-graph__swatch--${key}"`,
      );
    });
    const svg = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
    expect(svg).not.toContain("wk-graph__legend");
  });

  it("1509-S2 without a strap or cadence the key lists only W′ bal", () => {
    const html = draw(null, null);
    expect(html).toContain('<ul class="wk-graph__key"');
    const items = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) =>
      (m[1] ?? "").replace(/<[^>]*>/g, ""),
    );
    expect(items).toEqual(["W′ bal"]);
    expect(html).not.toContain("wk-graph-legend");
  });

  it("1509-S3 the key wraps with token gaps and swatches are token sized", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(
      new URL("./workouts.css", import.meta.url),
      "utf8",
    );
    const rule = (sel: string) =>
      css.match(
        new RegExp(`\\n${sel.replace(".", "\\.")}\\s*\\{([^}]*)\\}`),
      )?.[1] ?? "";
    const key = rule(".wk-graph__key");
    expect(key).toContain("display: flex");
    expect(key).toContain("flex-wrap: wrap");
    expect(key).toMatch(/gap:\s*var\(--space-/);
    const swatch = rule(".wk-graph__swatch");
    expect(swatch).toMatch(/width:\s*var\(--space-/);
    expect(swatch).toMatch(/height:\s*var\(--space-/);
  });
});
