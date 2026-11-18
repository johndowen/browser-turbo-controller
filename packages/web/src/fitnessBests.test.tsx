import type { FitnessDay, RideBests } from "@turbo/core";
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
const render = (n: number, rideBests: RideBests[], weightKg?: number) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: n }, (_, i) => day(i + 1))}
        error={null}
        onStartRide={() => {}}
        rideBests={rideBests}
        weightKg={weightKg}
      />,
    ),
  );
const bests: RideBests[] = [
  {
    id: "a",
    startedAt: new Date(2030, 0, 3, 8).getTime(),
    bests: [310, null, null, null],
    outdoor: false,
  },
];

describe("Fitness tab best power card", () => {
  it("returning Rider sees watts and date, and No best yet for the rest", () => {
    const t = render(20, bests);
    expect(t).toContain("5 seconds 310 W 3 Jan 2030");
    expect(t).toContain("No 20 minute best yet");
  });
  it("new Rider with under 7 days of history still sees the card", () => {
    const t = render(3, []);
    expect(t).toContain("Best power");
    expect(t).toContain("No 1 minute best yet");
  });
  it("returning Rider sees an Outdoor tag only on a best from an Outdoor Ride", () => {
    const outdoorOnly = render(
      20,
      bests.map((b) => ({ ...b, outdoor: true })),
    );
    expect(outdoorOnly).toContain("3 Jan 2030 Outdoor");
    expect(render(20, bests)).not.toContain("Outdoor");
  });
  it("returning Rider with a weight set sees watts per kilogram on every best", () => {
    const two = bests.map((b) => ({ ...b, bests: [310, 280, null, null] }));
    expect(render(20, two, 62)).toContain("310 W 5.00 W/kg");
    expect(render(20, two, 62)).toContain("280 W 4.52 W/kg");
    expect(render(20, two, 70)).toContain("310 W 4.43 W/kg");
  });
  it("new Rider with no weight set sees watts only", () => {
    const t = render(20, bests);
    expect(t).toContain("310 W");
    expect(t).not.toContain("W/kg");
  });

  it("returning Rider sees every best row with the same five columns, tagged or not", () => {
    const html = (outdoor: boolean) =>
      renderToStaticMarkup(
        <FitnessBody
          series={Array.from({ length: 20 }, (_, i) => day(i + 1))}
          error={null}
          onStartRide={() => {}}
          rideBests={bests.map((b) => ({ ...b, outdoor }))}
          weightKg={62}
        />,
      );
    for (const outdoor of [true, false]) {
      const row = html(outdoor).split("Best power")[1] ?? "";
      for (const c of ["watts", "wkg", "date", "outdoor"]) {
        expect(row).toContain(`fitness-bests-${c}`);
      }
    }
  });
});
