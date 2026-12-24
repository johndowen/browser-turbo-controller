import type { Library, PeakRide } from "@turbo/core";

export async function placePeakRides(
  library: Library,
  rides: readonly PeakRide[],
): Promise<number> {
  let placed = 0;
  for (const r of rides) {
    if (library.plans.some((p) => p.date === r.date)) continue;
    const result = await library.planWorkout(r.date, r.name, r.text);
    if (result.ok) placed += 1;
  }
  return placed;
}
