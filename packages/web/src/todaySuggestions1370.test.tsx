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
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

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
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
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

describe("1370 today's suggestions use the account's Form", () => {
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

describe("1531 held Planned Workout", () => {
  const held =
    "Tempo, planned for today. Not suggested: you rode Tempo in the last 3 days";
  const heldRides = past.map((r, i) => (i === 1 ? { ...r, name: "Tempo" } : r));
  const heldMarkup = async (withWorkouts: boolean) => {
    const store = new Map<string, string>([
      [
        "turbo.ftpGoal",
        JSON.stringify({
          outline: [
            {
              week: 1,
              start: "2030-01-14",
              targetLoad: 500,
              emphasis: "build",
              retest: false,
              z4plusShare: 0.05,
            },
          ],
        }),
      ],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    if (withWorkouts) {
      await library.create("Steady 90", "-90m 70%");
      await library.create("Spin", "-40m 55%");
    }
    await library.planWorkout(today, "Tempo", "-75m 85%");
    return renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        onRide={undefined}
      />,
    );
  };

  it("1531-S1 the held line follows the suggestions", async () => {
    const html = await heldMarkup(true);
    expect(html).toContain("Steady 90");
    expect(html).toContain("Spin");
    expect(html.match(/<p class="today-suggestions-held">/g)).toHaveLength(1);
    expect(html).toContain(`<p class="today-suggestions-held">${held}</p>`);
    expect(html.indexOf("</ul>")).toBeLessThan(
      html.indexOf("today-suggestions-held"),
    );
  });

  it("1531-S2 with no Workouts the section holds only the heading and the line", async () => {
    const html = await heldMarkup(false);
    expect(html).toBe(
      `<section class="today-suggestions" aria-label="Suggestions for today"><h2>Suggested for today</h2><p class="today-suggestions-held">${held}</p></section>`,
    );
  });
});
