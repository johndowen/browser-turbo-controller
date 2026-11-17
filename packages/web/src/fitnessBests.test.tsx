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
const render = (n: number, rideBests: RideBests[]) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: n }, (_, i) => day(i + 1))}
        error={null}
        onStartRide={() => {}}
        rideBests={rideBests}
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
    expect(t).toContain("5 seconds 310 W 2030-01-03");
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
    expect(outdoorOnly).toContain("2030-01-03 Outdoor");
    expect(render(20, bests)).not.toContain("Outdoor");
  });
});
