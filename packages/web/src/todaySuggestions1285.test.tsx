import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView.js";
import type { CalendarRange } from "./calendarRange.js";
import { TodaySuggestions } from "./TodaySuggestions.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";
import { WHATS_NEW } from "./whatsNew.js";

const today = "2030-01-16";
const WORKOUTS: [string, string][] = [
  ["Steady 90", "-90m 70%"],
  ["Steady 100", "-100m 70%"],
  ["Steady 110", "-110m 70%"],
  ["Spin", "-40m 55%"],
];
const ride = (offset: number, id = `r${offset}`): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id,
  name: "Ride",
  startedAt: new Date(2030, 0, 16 + offset, 8).getTime(),
  durationSeconds: 3600,
  load: 80,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const past = Array.from({ length: 28 }, (_, i) => ride(-(i + 1)));

const steadyForm = { fitness: 80, fatigue: 80, asOf: "2029-12-18" };

const openLibrary = async (ftp: number | null) => {
  const library = await Library.open(memoryLibraryStore(), () =>
    Math.random().toString(),
  );
  if (ftp !== null) await library.setFtp(ftp);
  for (const [name, text] of WORKOUTS) await library.create(name, text);
  return library;
};

const calendar = (
  library: Library,
  rides: RideSummary[],
  onRidePlan: (p: { name: string; text: string }) => void = () => undefined,
  extra: { narrow?: boolean; accountRange?: CalendarRange } = {},
) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={steadyForm}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      onRidePlan={onRidePlan}
      narrow={extra.narrow ?? false}
      today={today}
      initialRides={rides}
      accountRange={extra.accountRange}
    />,
  );

interface Tappable {
  type: unknown;
  props: { children?: ReactNode; onClick?: () => void };
}
const isElement = (n: unknown): n is Tappable =>
  typeof n === "object" && n !== null && "props" in n && "type" in n;
const buttons = (node: ReactNode, found: Tappable[] = []) => {
  if (Array.isArray(node)) for (const n of node) buttons(n, found);
  else if (isElement(node)) {
    if (node.type === "button") found.push(node);
    buttons(node.props.children, found);
  }
  return found;
};

const suggestionLoads = (html: string) => {
  const from = html.indexOf("Suggested for today");
  const block = html.slice(from, html.indexOf("</section>", from));
  return block.match(/Load \d+/g);
};

afterEach(() => vi.unstubAllGlobals());

describe("1285 today's ride suggestions", () => {
  it("1285-S3 three suggestions show, tapping one rides it, and a saved Ride hides them", async () => {
    const library = await openLibrary(250);
    const html = calendar(library, past);
    expect(html).toContain("Suggested for today");
    expect(suggestionLoads(html)).toHaveLength(3);
    const onRide = vi.fn();
    const tree = TodaySuggestions({
      today,
      plans: library.plans,
      rides: past,
      library,
      startingForm: steadyForm,
      onRide,
    });
    const taps = buttons(tree);
    expect(taps).toHaveLength(3);
    taps[0]?.props.onClick?.();
    expect(onRide).toHaveBeenCalledTimes(1);
    const arg = onRide.mock.calls[0]?.[0];
    expect(WORKOUTS).toContainEqual([arg?.name, arg?.text]);
    expect(calendar(library, [...past, ride(0, "today")])).not.toContain(
      "Suggested for today",
    );
  });

  it("1285-S13 without an FTP one line asks for it and nothing throws", async () => {
    const library = await openLibrary(null);
    const html = calendar(library, past);
    expect(html).not.toContain("Suggested for today");
    expect(html).toContain("Set an FTP to see ride suggestions");
  });

  it("1285-S14 offline the suggestions still show from local data and nothing is written", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchSpy);
    const library = await openLibrary(250);
    const rideFiles = memoryRideFileStore();
    const html = renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(rideFiles)}
        commands={rideCommandsFrom(rideFiles)}
        library={library}
        refreshKey={0}
        startingForm={steadyForm}
        onOpenSettings={() => undefined}
        onStartRide={() => undefined}
        onRidePlan={() => undefined}
        narrow={false}
        today={today}
        initialRides={past}
      />,
    );
    expect(suggestionLoads(html)).toHaveLength(3);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await rideFiles.ids()).toEqual([]);
  });
});

it("1962-S1 Today's suggestions come from the account's Workouts, not the device's", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "d1");
  await library.setFtp(250);
  await library.create("Device Steady", "-90m 70%");
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={steadyForm}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      onRidePlan={() => undefined}
      narrow={false}
      today={today}
      initialRides={past}
      accountWorkouts={[{ id: "a1", name: "Account Steady", text: "-90m 70%" }]}
    />,
  );
  expect(html).toContain("<b>Account Steady</b>");
  expect(html).not.toContain("Device Steady");
});

it("1986-S3 old device Workouts and plans in the store are not shown", async () => {
  const store = memoryLibraryStore();
  await store.putWorkout({ id: "w1", name: "Old Steady", text: "-90m 70%" });
  await store.putPlan({
    date: "2030-01-16",
    name: "Old Plan",
    text: "-60m 70%",
    load: 50,
  });
  const library = await Library.open(
    store,
    () => "n1",
    () => today,
  );
  await library.setFtp(250);
  const html = calendar(library, past);
  expect(html).not.toContain("Old Steady");
  expect(html).not.toContain("Old Plan");
});

describe("2471 no suggestions on a planned day", () => {
  const plan = {
    date: today,
    name: "Easy 75m",
    text: "-75m 60%",
    load: 40,
    createdWith: "Claude",
  };
  const gone = [
    "Suggested for today",
    "today-suggestions",
    "Suggestions for today",
    "planned for today",
  ];

  it("2471-S1 an account plan for today hides the suggestions, moved to tomorrow they return", async () => {
    const library = await openLibrary(250);
    for (const narrow of [false, true]) {
      const html = calendar(library, past, undefined, {
        narrow,
        accountRange: { rides: past, plans: [plan] } satisfies CalendarRange,
      });
      expect(html).toContain("Easy 75m");
      for (const g of gone) expect(html).not.toContain(g);
    }
    const html = calendar(library, past, undefined, {
      accountRange: {
        rides: past,
        plans: [{ ...plan, date: "2030-01-17" }],
      } satisfies CalendarRange,
    });
    expect(html.split("<h2>Suggested for today</h2>")).toHaveLength(2);
    expect(suggestionLoads(html)).toHaveLength(3);
  });

  it("2471-S2 a device plan hides the suggestions; an account without it shows them", async () => {
    const library = await openLibrary(250);
    await library.planWorkout(today, "Easy 75m", "-75m 60%");
    const html = calendar(library, past);
    expect(html).toContain("Easy 75m");
    expect(html).not.toContain("Suggested for today");
    expect(html).not.toContain("today-suggestions");
    const other = calendar(library, past, undefined, {
      accountRange: { rides: past, plans: [] } satisfies CalendarRange,
    });
    expect(other.split("<h2>Suggested for today</h2>")).toHaveLength(2);
    expect(suggestionLoads(other)).toHaveLength(3);
  });

  it("2471-S4 What's new starts with the no suggestions item", () => {
    expect(WHATS_NEW[0]).toEqual({
      id: "no-suggestions-on-planned-days",
      date: "2027-01-02",
      kind: "feature",
      title: "No suggestions on a planned day",
      text: "When a Workout is planned for today, the Calendar no longer suggests other rides.",
    });
  });
});
