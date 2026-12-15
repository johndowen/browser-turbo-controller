import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { expect } from "./expectShim.mjs";

const read = (f) =>
  readFileSync(new URL(`../../e2e/${f}`, import.meta.url), "utf8");
const body = (src, name) => {
  const i = src.indexOf(`function ${name}(`);
  return src.slice(i, src.indexOf("\n}\n", i));
};

describe("1231-S1 helpers open Workouts first", () => {
  const h = read("helpers.ts");
  it("1231-S1 exports openWorkouts and calls it before first click", () => {
    expect(h).toMatch(/export async function openWorkouts\(/);
    for (const n of ["openBlankWorkout", "reopenWorkout"]) {
      const b = body(h, n);
      expect(b.indexOf("openWorkouts(page)")).toBeGreaterThan(-1);
      expect(b.indexOf("openWorkouts(page)")).toBeLessThan(
        b.indexOf(".click("),
      );
    }
    expect(
      body(h, "completeSetup").match(/openWorkouts\(page\)/g),
    ).toHaveLength(2);
  });
});

describe("1231-S2 specs open Workouts before Mine / New Workout", () => {
  for (const f of [
    "library-planning",
    "workout-filters-persist",
    "workouts",
    "layout-sweep",
  ]) {
    it(`1231-S2 ${f}`, () => {
      expect(read("helpers.ts")).toMatch(
        /export async function openWorkouts\(/,
      );
      const lines = read(`${f}.spec.ts`).split("\n");
      let opened = false;
      lines.forEach((l, i) => {
        if (/^test\(|^\s+test\(/.test(l)) opened = false;
        if (/openWorkouts\(page\)|name: "Workouts"/.test(l)) opened = true;
        if (/name: "(Mine|New Workout)", exact: true \}\)\s*\.click/.test(l))
          expect(opened, `${f}:${i + 1}`).toBe(true);
      });
    });
  }
});
