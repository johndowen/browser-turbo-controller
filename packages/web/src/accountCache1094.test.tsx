import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";
import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";

const mod = await import("./accountCache.js").catch(() => undefined);
const library = await Library.open(memoryLibraryStore(), () => "id");
const at1605 = new Date(2026, 11, 7, 16, 5).getTime();

const isCalendar = (v: unknown): v is { rides: { name: string }[] } =>
  typeof v === "object" && v !== null && "rides" in v;
const view = (props: Record<string, unknown>) =>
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
      today="2026-12-08"
      {...props}
    />,
  );
const range = (name: string) => ({
  rides: [
    {
      id: name,
      name,
      startedAt: at1605,
      durationSeconds: 900,
      load: 10,
      plannedLoad: null,
      loadSource: "power" as const,
      outdoor: false,
      averagePower: null,
      averageHeartRate: null,
      distanceMeters: null,
      powerGraph: [],
    },
  ],
  plans: [],
});

it("1094-S1 offline, the cached answer shows at once with the note from its time", () => {
  expect(mod?.offlineNote(at1605, false)).toBe(
    "Offline, showing data from 16:05",
  );
  const html = view({
    accountRange: range("Cached Spin"),
    offlineNote: mod?.offlineNote(at1605, false),
  });
  expect(html).toContain("Cached Spin");
  expect(html).toContain("Offline, showing data from 16:05");
});

it("1094-S2 online there is no note, and the fresh answer replaces the cached one", async () => {
  expect(mod?.offlineNote(at1605, true)).toBeNull();
  const persister = mod?.answerPersister("s2");
  const first = new QueryClient();
  first.setQueryData(["calendar"], range("Cached Spin"), {
    updatedAt: at1605,
  });
  const saved = mod?.persistedAnswers(first);
  if (saved) await persister?.persistClient(saved);
  const second = new QueryClient();
  await mod?.restoreAnswers(second, "s2");
  expect(second.getQueryData(["calendar"])).toEqual(range("Cached Spin"));
  expect(second.getQueryState(["calendar"])?.dataUpdatedAt).toBe(at1605);
  second.setQueryData(["calendar"], range("Fresh Spin"));
  expect(view({ accountRange: second.getQueryData(["calendar"]) })).toContain(
    "Fresh Spin",
  );
  expect(view({ accountRange: range("Fresh Spin") })).not.toContain("Offline");
});

it("1094-S3 nothing on the device can change the cached answer", async () => {
  const persister = mod?.answerPersister("s3");
  const client = new QueryClient();
  client.setQueryData(["calendar"], range("Cached Spin"), {
    updatedAt: at1605,
  });
  const saved = mod?.persistedAnswers(client);
  if (saved) await persister?.persistClient(saved);
  const got = await mod?.readAnswer("s3", ["calendar"]);
  expect(got).toBeDefined();
  const rides = isCalendar(got) ? got.rides : [];
  expect(rides).toHaveLength(1);
  expect(() => {
    for (const r of rides) r.name = "Tampered";
  }).toThrow();
  expect(() => {
    rides.push({ name: "Extra" });
  }).toThrow();
  const again = await mod?.readAnswer("s3", ["calendar"]);
  expect(JSON.stringify(again)).toContain("Cached Spin");
  expect(JSON.stringify(again)).not.toContain("Tampered");
});
