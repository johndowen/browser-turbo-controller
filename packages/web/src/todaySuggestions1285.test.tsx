import {
  type FitnessDay,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { TodaySuggestions } from "./TodaySuggestions.js";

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
  accountFitness?: { days: FitnessDay[] | undefined },
) =>
  renderToStaticMarkup(
    <CalendarView
      rideFiles={memoryRideFileStore()}
      library={library}
      refreshKey={0}
      startingForm={steadyForm}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      onRidePlan={onRidePlan}
      narrow={false}
      today={today}
      initialRides={rides}
      accountFitness={accountFitness}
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
        rideFiles={rideFiles}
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

  it("1370-S2 the 1285 behaviour holds with no account days, including direct calls", async () => {
    const library = await openLibrary(250);
    const onRide = vi.fn();
    const tree = TodaySuggestions({
      today,
      rides: past,
      library,
      startingForm: steadyForm,
      onRide,
    });
    const taps = buttons(tree);
    expect(taps).toHaveLength(3);
    taps[0]?.props.onClick?.();
    expect(onRide).toHaveBeenCalledTimes(1);
    expect(suggestionLoads(calendar(library, past))).toHaveLength(3);
    expect(calendar(library, past)).not.toContain("High risk");
    expect(calendar(library, [...past, ride(0, "today")])).not.toContain(
      "Suggested for today",
    );
    expect(calendar(await openLibrary(null), past)).toContain(
      "Set an FTP to see ride suggestions",
    );
  });

  it("1370-S1 suggestions use the account's latest Form on or before today", async () => {
    const library = await openLibrary(250);
    const day = (date: string, form: number): FitnessDay => ({
      date,
      load: 0,
      fitness: 80,
      fatigue: 80 - form,
      form,
    });
    const days = [day("2030-01-15", -40), day("2030-01-20", 25)];
    const reason = "Form is in High risk, so an easy ride";
    const withAccount = calendar(library, past, undefined, { days });
    expect(withAccount).toContain("Suggested for today");
    const shown = suggestionLoads(withAccount) ?? [];
    expect(shown.length).toBeGreaterThan(0);
    expect(withAccount.split(reason).length - 1).toBe(shown.length);
    for (const accountFitness of [{ days: undefined }, undefined]) {
      const html = calendar(library, past, undefined, accountFitness);
      expect(html).toContain("Suggested for today");
      expect(html).not.toContain("High risk");
    }
  });
});
