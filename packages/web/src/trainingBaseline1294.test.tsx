import type { TrainingBaseline } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";
import { formatDuration } from "./format.js";

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const starts = [
  "2026-11-09",
  "2026-11-16",
  "2026-11-23",
  "2026-11-30",
  "2026-12-07",
  "2026-12-14",
];
const baseline: TrainingBaseline = {
  ftp: 200,
  weeks: starts.map((weekStart, i) => ({
    weekStart,
    load: 100 + i,
    zones: [61 + i, 0, 0, 0, 0, 0, 0],
    bands: { low: 61 + i, tempo: 0, high: 0 },
    noPower: i,
    notAvailable: i + 10,
  })),
  totalZones: [4001, 0, 0, 0, 0, 0, 0],
  totalBands: { low: 4001, tempo: 0, high: 0 },
};
const render = (b: TrainingBaseline) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={[
          { date: "2026-12-14", load: 1, fitness: 1, fatigue: 1, form: 0 },
        ]}
        error={null}
        onStartRide={() => {}}
        baseline={b}
      />,
    ),
  );

describe("1294 Fitness baseline", () => {
  it("1294-S9 shows each week's load, zone and band times, totals and counts", () => {
    const t = render(baseline);
    for (const w of baseline.weeks) {
      expect(t).toContain(w.weekStart);
      expect(t).toContain(String(w.load));
      expect(t).toContain(formatDuration(w.zones?.[0] ?? 0));
    }
    expect(t).toContain(formatDuration(4001));
    expect(t).toContain("Z4+");
    expect(t).toContain("No power");
    expect(t).toContain("Not available");
    expect(t).toContain("15");
  });
  it("1294-S4 with no FTP shows load but no zone or band times", () => {
    const t = render({
      ftp: null,
      weeks: baseline.weeks.map((w) => ({ ...w, zones: null, bands: null })),
      totalZones: null,
      totalBands: null,
    });
    expect(t).toContain("101");
    expect(t).not.toContain("Z4+");
    expect(t).not.toContain("1m01s");
  });
});
