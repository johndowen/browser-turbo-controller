import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  type RideSummary,
  simulatedTurbo,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RideHistory } from "./RideHistory.js";

const mod = await import("./openAccountRide.js").catch(() => undefined);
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

const recordedLines = () => {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Account only",
    text: "Warmup\n-30s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file("x"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(150);
  started.ride.tick();
  for (let i = 0; i < 40; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return store.read("x");
};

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
      rideFiles={counting}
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

it("1092-S2 opening a listed Ride this device lacks downloads its file then and analyses it", async () => {
  const lines = await recordedLines();
  const files = memoryRideFileStore();
  const downloads: string[] = [];
  const analysis = await mod?.openAccountRide(files, "missing", async (id) => {
    downloads.push(id);
    return lines;
  });
  expect(downloads).toEqual(["missing"]);
  expect(analysis?.name).toBe("Account only");
});
