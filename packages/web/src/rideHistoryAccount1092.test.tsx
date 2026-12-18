import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RideHistory } from "./RideHistory.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");

const summary = (n: number): RideSummary => ({
  id: `r${n}`,
  name: `Ride number ${n}`,
  startedAt: new Date(2026, 10, n, 18).getTime(),
  durationSeconds: 1800 + n,
  load: 10 + n,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

it("1092-S1 Ride History lists all 12 account Rides newest first and downloads no Ride File", () => {
  const rides = Array.from({ length: 12 }, (_, i) => summary(i + 1));
  const files = memoryRideFileStore();
  let reads = 0;
  const counting = {
    ...files,
    read: async (id: string) => {
      reads++;
      return files.read(id);
    },
  };
  const html = renderToStaticMarkup(
    <RideHistory
      waiting={waitingRidesFrom(counting)}
      commands={rideCommandsFrom(counting)}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
      accountRange={{ rides, plans: [] }}
    />,
  );
  const at = (n: number) => html.indexOf(`Ride number ${n}<`);
  for (let n = 1; n <= 12; n++) expect(at(n)).toBeGreaterThan(-1);
  for (let n = 1; n < 12; n++) expect(at(n + 1)).toBeLessThan(at(n));
  expect(html).toContain(">22<");
  expect(reads).toBe(0);
});
