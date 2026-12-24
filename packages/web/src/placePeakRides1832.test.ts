import { Library, memoryLibraryStore } from "@turbo/core";
import { expect, it } from "vitest";

const mod = await import("./placePeakRides.js").catch(() => undefined);
const placePeakRides = mod?.placePeakRides ?? (async () => 0);

it("1832-S1 a day with a Planned Workout keeps it and the other days get the rides", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(250);
  await library.planWorkout("2026-12-16", "Later Plan", "-60m 75%");
  const ride = (date: string, m: number) => ({
    date,
    name: `Endurance ${m} min`,
    text: `-${m}m 70%`,
    load: 1,
  });
  const n = await placePeakRides(library, [
    ride("2026-12-09", 81),
    ride("2026-12-16", 81),
    ride("2026-12-17", 80),
  ]);
  expect(n).toBe(2);
  expect(library.plans.map((p) => [p.date, p.name, p.text])).toEqual([
    ["2026-12-09", "Endurance 81 min", "-81m 70%"],
    ["2026-12-16", "Later Plan", "-60m 75%"],
    ["2026-12-17", "Endurance 80 min", "-80m 70%"],
  ]);
});
