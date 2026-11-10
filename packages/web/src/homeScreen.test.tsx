import { Library, memoryLibraryStore, type RideSummary } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "./components.js";
import { HomeView } from "./HomeScreen.js";
import { checklist, weekTotal } from "./homeState.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const noop = () => undefined;
const ride = (startedAt: number, load: number): RideSummary =>
  ({
    id: String(startedAt),
    name: "Endurance 60",
    startedAt,
    durationSeconds: 3600,
    load,
  }) as RideSummary;
const today = new Date(2026, 10, 11, 12); // a Wednesday
const render = (rides: RideSummary[], extra = {}) =>
  renderToStaticMarkup(
    <HomeView
      library={library}
      rides={rides}
      turboUsed={false}
      interrupted={null}
      canResume
      onResume={noop}
      onDiscard={noop}
      onRide={noop}
      onSetNumbers={noop}
      onOpenWelcome={noop}
      onboardingOpen={false}
      today={today}
      {...extra}
    />,
  );

describe("Home checklist", () => {
  it("ticks each step from its own condition", () => {
    const none = checklist({ profileSet: false, turboUsed: false, rides: [] });
    expect(none.map((i) => i.done)).toEqual([false, false, false]);
    expect(
      checklist({ profileSet: true, turboUsed: false, rides: [] }).map(
        (i) => i.done,
      ),
    ).toEqual([true, false, false]);
    expect(
      checklist({ profileSet: true, turboUsed: true, rides: [] }).map(
        (i) => i.done,
      ),
    ).toEqual([true, true, false]);
    expect(
      checklist({
        profileSet: true,
        turboUsed: false,
        rides: [ride(1, 1)],
      }).map((i) => i.done),
    ).toEqual([true, true, true]);
  });
});

describe("Home for a new Rider", () => {
  const html = render([]);
  it("shows the checklist with a plain-text Turbo step and one primary action", () => {
    expect(html).toContain("Getting started");
    expect(html).toContain("A Turbo is paired when a Ride is started.");
    expect(html).not.toContain("Connect Turbo");
    expect(html).not.toContain("Try simulated Turbo");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });
  it("shows the Resume prompt on Home", () => {
    const h = render([], {
      interrupted: { id: "x", state: { name: "Sprint", workoutSeconds: 90 } },
    });
    expect(h).toContain("Resume Ride");
    expect(h).toContain("Discard");
  });
});

describe("Home for a returning Rider", () => {
  const monday = new Date(2026, 10, 9, 8).getTime();
  const html = render([ride(monday, 50), ride(monday - 86400000 * 3, 40)]);
  it("offers the next Ride in one step and this week's total", () => {
    expect(html).not.toContain("Getting started");
    expect(html).toContain("Your last Workout");
    expect(html).toMatch(/btn--primary[^>]*>Ride</);
    expect(html).toContain("1 Ride");
    expect(html).toContain("Load 50");
  });
  it("sums only this week", () => {
    expect(
      weekTotal(
        [ride(monday, 50), ride(new Date(2026, 10, 8, 23).getTime(), 40)],
        today,
      ).load,
    ).toBe(50);
  });
});

describe("Home with today's Planned Workout", () => {
  it("leads with the plan, even for a new Rider, and rides the plan's copy", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "id");
    await lib.setFtp(200);
    await lib.planWorkout("2026-11-11", "Steady", "-60m 100%");
    await lib.planWorkout("2026-11-12", "Other", "-30m 80%");
    const rode: unknown[] = [];
    const props = {
      library: lib,
      rides: [] as RideSummary[],
      turboUsed: false,
      interrupted: null,
      canResume: true,
      onResume: noop,
      onDiscard: noop,
      onRide: (r: unknown) => rode.push(r),
      onSetNumbers: noop,
      onOpenWelcome: noop,
      onboardingOpen: false,
      today,
    };
    const html = renderToStaticMarkup(<HomeView {...props} />);
    expect(html).toContain("Today&#x27;s plan");
    expect(html).toContain("Steady");
    expect(html).not.toContain("Getting started");
    // Start the Ride from the Ride button on the plan card.
    const buttons: { onClick?: () => void; children?: unknown }[] = [];
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      const el = n as {
        type?: unknown;
        props?: { onClick?: () => void; children?: unknown };
      };
      if ((el.type === "button" || el.type === Button) && el.props)
        buttons.push(el.props);
      const kids = el.props?.children ?? (Array.isArray(n) ? n : undefined);
      for (const k of Array.isArray(kids) ? kids : [kids]) walk(k);
    };
    walk(HomeView(props));
    buttons.find((b) => b.children === "Ride")?.onClick?.();
    expect(rode).toEqual([
      { kind: "planned", name: "Steady", text: "-60m 100%" },
    ]);
  });
});
