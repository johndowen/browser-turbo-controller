import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const mod = await import("./SeasonPhaseLine.js").catch(() => undefined);

it("1566-S1 the line names the phase and why, and is empty with no plan", () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
    ],
  };
  const render = (p: typeof plan | null) =>
    mod
      ? renderToStaticMarkup(
          <mod.SeasonPhaseLine plan={p} today="2030-01-01" />,
        )
      : "missing";
  expect(render(plan)).toBe(
    '<p class="season-phase">Base: 26 weeks to Summer peak</p>',
  );
  expect(render(null)).toBe("");
});
