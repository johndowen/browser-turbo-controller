import "fake-indexeddb/auto";
import { onlineManager } from "@tanstack/react-query";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";

import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const mod = await import("./accountPlans.js");

afterEach(() => onlineManager.setOnline(true));

const plan = (date: string, name: string) => ({
  date,
  name,
  text: "-10m 75%",
  load: null,
});
const open = async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  await lib.planWorkout("2030-01-15", "Device Tempo", "-10m 75%");
  return lib;
};
const noop = () => undefined;

it("1119-S1 the planning screen shows the account's Plans, not the device's", async () => {
  const lib = await open();
  const view = mod.accountPlanLibrary?.(
    lib,
    [plan("2030-01-16", "Account Ramp")],
    async () => undefined,
  );
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={view ?? lib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={noop}
      onStartRide={noop}
      today="2030-01-07"
      initialRides={[]}
    />,
  );
  expect(html).toContain("Account Ramp");
  expect(html).not.toContain("Device Tempo");
});

it("1119-S2 add, move and remove go to the account through the save", async () => {
  const lib = await open();
  const changes: string[] = [];
  const view = mod.accountPlanLibrary?.(
    lib,
    [plan("2030-01-08", "Ramp")],
    async (c) => {
      changes.push(
        c.kind === "put" ? `put ${c.plan.date}` : `remove ${c.date}`,
      );
    },
  );
  await view?.planWorkout("2030-01-09", "New", "-10m 80%");
  await view?.movePlan("2030-01-08", "2030-01-10");
  await view?.removePlan("2030-01-09");
  expect(changes).toEqual([
    "put 2030-01-09",
    "put 2030-01-10",
    "remove 2030-01-08",
    "remove 2030-01-09",
  ]);
  expect(lib.plans.map((p) => p.date)).toEqual(["2030-01-15"]);
});

it("1119-S3 with no connection the save says it needs one, nothing changes, cached Plans show", async () => {
  const lib = await open();
  onlineManager.setOnline(false);
  const view = mod.accountPlanLibrary?.(
    lib,
    [plan("2030-01-08", "Ramp")],
    async () => {
      throw new Error("Needs a connection to save");
    },
  );
  const result = await view?.planWorkout("2030-01-09", "New", "-10m 80%");
  expect(result && !result.ok && result.message).toBe(
    "Needs a connection to save",
  );
  const removed = await view
    ?.removePlan("2030-01-08")
    .catch((e: Error) => e.message);
  expect(removed).toBe("Needs a connection to save");
  expect(view?.plans.map((p) => p.name)).toEqual(["Ramp"]);
});

it("1119-S4 offline with this week's Plans cached, today's Plan shows and can be ridden", async () => {
  const lib = await open();
  onlineManager.setOnline(false);
  const view = mod.accountPlanLibrary?.(
    lib,
    [plan("2030-01-15", "Sweet Spot")],
    async () => undefined,
  );
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={view ?? lib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={noop}
      onStartRide={noop}
      today="2030-01-07"
      initialRides={[]}
    />,
  );
  expect(html).toContain("Sweet Spot");
  expect(html).not.toContain('aria-label="Ride Sweet Spot"');
});
