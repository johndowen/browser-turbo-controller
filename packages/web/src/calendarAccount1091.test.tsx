import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const mod = await import("./calendarRange.js").catch(() => undefined);
const library = await Library.open(memoryLibraryStore(), () => "id");
const at = (day: number, month = 11) =>
  new Date(2026, month - 1, day, 18).getTime();
const rec = (id: string, name: string, startedAt: number, load: number) => ({
  id,
  name,
  startedAt,
  durationSeconds: 1800,
  load,
  summary: null,
});
const body = {
  rides: [
    rec("a", "Alpha", at(30), 41),
    rec("b", "Bravo", at(2, 12), 52),
    rec("c", "Charlie", at(7, 12), 63),
  ],
  plans: [
    {
      date: "2026-12-10",
      name: "Future Plan",
      text: "x",
      load: 50,
      fulfilledBy: null,
    },
    {
      date: "2026-12-07",
      name: "Charlie",
      text: "x",
      load: 60,
      fulfilledBy: "c",
    },
  ],
};
const calls: string[] = [];
const fakeFetch: typeof fetch = async (url) => {
  calls.push(String(url));
  return new Response(JSON.stringify(body));
};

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
const range = async () =>
  mod?.fetchCalendarRange(fakeFetch, "t", "2026-11-30", "2026-12-13", 0);

it("1091-S1 the Calendar shows the account's Rides and Plans from one request", async () => {
  const got = await range();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain("from=2026-11-30");
  const html = view({ accountRange: got });
  for (const n of ["Alpha", "Bravo", "Charlie"]) expect(html).toContain(n);
  expect(html).toContain("Load</dt><dd>41");
  expect(html).toContain("Future Plan");
  expect(html).not.toContain("Waiting to upload");
});

it("1091-S2 a Ride the account matches to a Plan shows instead of the Plan's card", async () => {
  const got = await range();
  const html = view({
    accountRange: got && {
      ...got,
      plans: got.plans.filter((p) => p.date === "2026-12-07"),
    },
  });
  expect(html).toContain("<b>Charlie</b>");
  expect(html).not.toContain("Move to");
  expect(html).not.toContain(">Remove<");
});

it("1091-S3 a Ride still in the outbox shows Waiting to upload", async () => {
  const local: RideSummary = {
    outdoor: false,
    loadSource: "power",
    id: "mine",
    name: "Local Spin",
    startedAt: at(8, 12),
    durationSeconds: 900,
    load: 20,
    plannedLoad: null,
    averagePower: 100,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  };
  const html = view({
    accountRange: await range(),
    initialRides: [local],
    waitingIds: new Set(["mine"]),
  });
  expect(html).toContain("Local Spin");
  expect(html).toContain("Waiting to upload");
});

it("1091-S4 the Calendar without an account range still shows this device's Rides", () => {
  const local: RideSummary = {
    outdoor: false,
    loadSource: "power",
    id: "kept",
    name: "Kept Spin",
    startedAt: at(8, 12),
    durationSeconds: 900,
    load: 20,
    plannedLoad: null,
    averagePower: 100,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  };
  const html = view({ initialRides: [local] });
  expect(html).toContain("Kept Spin");
  expect(html).not.toContain("Waiting to upload");
});

it("2109-S1 calendarListShown answers each case of online, auth, status and what this opening loaded", () => {
  type Q = {
    online: boolean;
    auth: "unknown" | "in" | "out";
    status: "pending" | "success" | "error";
    loadedThisOpening: boolean;
    holdsJustFinished: boolean;
  };
  const q = (
    online: boolean,
    auth: Q["auth"],
    status: Q["status"],
    loadedThisOpening: boolean,
    holdsJustFinished: boolean,
  ): Q => ({ online, auth, status, loadedThisOpening, holdsJustFinished });
  const shown = (x: Q) => mod?.calendarListShown?.(x);
  expect(shown(q(true, "in", "success", false, false))).toBe("loading");
  expect(shown(q(true, "in", "success", false, true))).toBe("ready");
  expect(shown(q(true, "unknown", "success", false, true))).toBe("ready");
  expect(shown(q(true, "in", "success", true, false))).toBe("ready");
  expect(shown(q(true, "in", "pending", false, false))).toBe("loading");
  expect(shown(q(true, "unknown", "pending", false, false))).toBe("loading");
  expect(shown(q(true, "in", "error", true, false))).toBe("failed");
  expect(shown(q(true, "in", "error", false, false))).toBe("loading");
  expect(shown(q(false, "in", "success", false, false))).toBe("offline");
  expect(shown(q(false, "unknown", "pending", false, false))).toBe("offline");
  expect(shown(q(true, "out", "pending", false, false))).toBe("device");
  expect(shown(q(false, "out", "pending", false, false))).toBe("device");
});
