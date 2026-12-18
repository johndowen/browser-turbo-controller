// biome-ignore-all lint/suspicious/noFocusedTests: `fit` is the FIT file test helper
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Library,
  listRides,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
  trainingCalendar,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const { importFitForDay, importResultText } = await import(
  "./dayImportFit.js"
).catch(() => ({ importFitForDay: undefined, importResultText: undefined }));

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const BASE = Math.round(
  (new Date(2026, 10, 1, 8).getTime() - FIT_EPOCH_MS) / 1000,
);

function crc16(bytes: number[]): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[byte & 0xf] ?? 0);
    tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
}
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

function fit(
  serial: number,
  seconds: number,
  power = 200,
  offset = 0,
): Uint8Array {
  const START = BASE + offset;
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    4,
    253,
    4,
    0x86,
    3,
    1,
    2,
    5,
    4,
    0x86,
    7,
    2,
    0x84,
  );
  for (let t = 0; t < seconds; t++)
    body.push(
      1,
      ...le(START + t, 4),
      130,
      ...le(t * 5 * 100, 4),
      ...le(power, 2),
    );
  const header = [
    14,
    0x20,
    ...le(2132, 2),
    ...le(body.length, 4),
    0x2e,
    0x46,
    0x49,
    0x54,
  ];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Uint8Array.from([...all, ...le(crc16(all), 2)]);
}

const library = await Library.open(memoryLibraryStore(), () => "id");
await library.setFtp(200);

const ride: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "r1",
  name: "Morning",
  startedAt: new Date(2026, 10, 9, 8).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};

const html = (today: string) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today={today}
      initialRides={[ride]}
    />,
  );

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? e.name === "node_modules" || e.name === "dist"
        ? []
        : sources(join(dir, e.name))
      : /\.tsx?$/.test(e.name) && !/\.(test|spec)\./.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );

describe("1000 import a FIT file from a Calendar day's menu", () => {
  it("1000-S1 every day's menu offers Import a FIT file, and a plannable day still offers Plan", () => {
    const out = html("2026-11-10");
    const imports = out.split("Import a FIT file").length - 1;
    expect(imports).toBeGreaterThanOrEqual(7);
    expect(out).toContain("Plan a Workout on");
  });

  it("1000-S2 a FIT file imported for a day shows as a Ride on that day and goes to the next sync", async () => {
    const store = memoryRideFileStore();
    const results = await importFitForDay?.(
      [{ name: "a.fit", bytes: fit(1, 600) }],
      { ftp: 200, thresholdHeartRate: 170 },
      store,
    );
    expect(results?.map((r) => r.status)).toEqual(["imported"]);
    const rides = await listRides(store);
    const { weeks } = trainingCalendar({
      rides,
      plans: library.plans,
      today: "2026-11-10",
    });
    const day = weeks.flatMap((w) => w.days).find((d) => d.rides.length > 0);
    expect(day?.date).toBe("2026-11-01");
  });

  it("1000-S3 a FIT file already held is skipped with the Settings Data message", async () => {
    const store = memoryRideFileStore();
    const t = { ftp: 200, thresholdHeartRate: 170 };
    await importFitForDay?.([{ name: "a.fit", bytes: fit(1, 600) }], t, store);
    const again = await importFitForDay?.(
      [{ name: "a.fit", bytes: fit(1, 600) }],
      t,
      store,
    );
    const first = again?.[0];
    expect(first && importResultText?.(first)).toBe(
      "Skipped. Already imported",
    );
  });

  it("1000-S4 FIT files are imported in one module only", () => {
    const root = join(__dirname, "..", "..", "..");
    const callers = [
      ...sources(join(root, "packages", "core", "src")),
      ...sources(join(root, "packages", "web", "src")),
      ...sources(join(root, "packages", "server", "api")),
    ]
      .filter((f) => /\bimportFitFiles\b/.test(readFileSync(f, "utf8")))
      .map((f) => f.slice(root.length + 1).replaceAll("\\", "/"))
      .sort();
    expect(callers).toEqual([
      "packages/core/src/fitImportModule.ts",
      "packages/core/src/index.ts",
      "packages/core/src/outdoorStore.ts",
    ]);
  });
});
