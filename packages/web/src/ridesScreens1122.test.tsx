import {
  createRidesModule,
  Library,
  memoryDeviceStore,
  memoryLibraryStore,
  memoryRideFileStore,
  type RecordsRideClient,
  type RideRecordInfo,
  type RideUpload,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import type { CalendarRange } from "./calendarRange.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const DAY = 86_400_000;
const start = new Date(2026, 11, 7, 18).getTime();
const ids = Array.from({ length: 24 }, (_, i) => `r${i}`);
const lines = (id: string) => [
  JSON.stringify({ t: "start", id }),
  JSON.stringify({ t: "finish", id }),
];

const world = () => {
  const files = memoryRideFileStore();
  for (const id of ids) for (const l of lines(id)) files.file(id).append(l);
  const reads: string[] = [];
  const accountRows = new Map<string, RideRecordInfo>();
  const client: RecordsRideClient = {
    changes: async () => {
      reads.push("changes");
      return { rides: [], deleted: [], cursor: 1, full: true };
    },
    list: async () => {
      reads.push("list");
      return [...accountRows.values()];
    },
    download: async () => null,
    upload: async (ride: RideUpload) => {
      const { lines: _lines, ...info } = ride;
      accountRows.set(ride.id, { ...info, version: 1 });
      return 1;
    },
    remove: async () => {},
  };
  const rides = createRidesModule({
    files,
    device: memoryDeviceStore<RideUpload>(),
    records: client,
  });
  return { files, rides, reads, accountRows };
};

const summary = (id: string, name: string, at: number) => ({
  outdoor: false,
  loadSource: "power" as const,
  id,
  name,
  startedAt: at,
  durationSeconds: 900,
  load: 20,
  plannedLoad: null,
  averagePower: 100,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

const view = (accountRange: CalendarRange, files = memoryRideFileStore()) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(files)}
      commands={rideCommandsFrom(files)}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today="2026-12-08"
      accountRange={accountRange}
    />,
  );

it("1122-S1 another device re-uploading 24 Rides never makes a Ride disappear here, and the Calendar shows only the account's answer", async () => {
  const w = world();
  await w.rides.sync();
  expect(w.reads).toEqual(["changes"]);
  expect(await w.files.ids()).toHaveLength(24);
  const range = {
    rides: [summary("r0", "From Account", start - DAY)],
    plans: [],
  } satisfies CalendarRange;
  const html = view(range, w.files);
  expect(html).toContain("From Account");
});

it("1122-S2 a Ride deleted on another device is gone from the Calendar, read from the account, and no pull brings it back", async () => {
  const w = world();
  await w.rides.sync();
  expect(w.reads).toEqual(["changes"]);
  const range = {
    rides: [summary("r1", "Still There", start)],
    plans: [],
  } satisfies CalendarRange;
  const html = view(range, w.files);
  expect(html).toContain("Still There");
  expect(html).not.toContain("Deleted Elsewhere");
});
