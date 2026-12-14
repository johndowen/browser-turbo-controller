import type { FitnessDay, RideBests } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const day = (n: number): FitnessDay => ({
  date: `2030-01-${String(n).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form: 0,
});
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const render = (n: number, rideBests: RideBests[], weightKg?: number) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: n }, (_, i) => day(i + 1))}
        error={null}
        onStartRide={() => {}}
        rideBests={rideBests}
        weightKg={weightKg}
      />,
    ),
  );
const bests: RideBests[] = [
  {
    id: "a",
    startedAt: new Date(2030, 0, 3, 8).getTime(),
    bests: [310, null, null, null],
    outdoor: false,
  },
];

describe("Fitness tab best power card", () => {
  it("returning Rider sees watts and date, and No best yet for the rest", () => {
    const t = render(20, bests);
    expect(t).toContain("5 seconds 310 W 3 Jan 2030");
    expect(t).toContain("No 20 minute best yet");
  });
  it("new Rider with under 7 days of history still sees the card", () => {
    const t = render(3, []);
    expect(t).toContain("Best power");
    expect(t).toContain("No 1 minute best yet");
  });
  it("returning Rider sees an Outdoor tag only on a best from an Outdoor Ride", () => {
    const outdoorOnly = render(
      20,
      bests.map((b) => ({ ...b, outdoor: true })),
    );
    expect(outdoorOnly).toContain("3 Jan 2030 Outdoor");
    expect(render(20, bests)).not.toContain("Outdoor");
  });
  it("returning Rider with a weight set sees watts per kilogram on every best", () => {
    const two = bests.map((b) => ({ ...b, bests: [310, 280, null, null] }));
    expect(render(20, two, 62)).toContain("310 W 5.00 W/kg");
    expect(render(20, two, 62)).toContain("280 W 4.52 W/kg");
    expect(render(20, two, 70)).toContain("310 W 4.43 W/kg");
  });
  it("new Rider with no weight set sees watts only", () => {
    const t = render(20, bests);
    expect(t).toContain("310 W");
    expect(t).not.toContain("W/kg");
  });

  it("returning Rider sees every best row with the same five columns, tagged or not", () => {
    const html = (outdoor: boolean) =>
      renderToStaticMarkup(
        <FitnessBody
          series={Array.from({ length: 20 }, (_, i) => day(i + 1))}
          error={null}
          onStartRide={() => {}}
          rideBests={bests.map((b) => ({ ...b, outdoor }))}
          weightKg={62}
        />,
      );
    for (const outdoor of [true, false]) {
      const row = html(outdoor).split("Best power")[1] ?? "";
      for (const c of ["watts", "wkg", "date", "outdoor"]) {
        expect(row).toContain(`fitness-bests-${c}`);
      }
    }
  });
});

describe("Fitness charts scale and dates", () => {
  const html = renderToStaticMarkup(
    <FitnessBody
      series={Array.from({ length: 20 }, (_, i) => day(i + 1))}
      error={null}
      onStartRide={() => {}}
      rideBests={[]}
    />,
  );
  it("returning Rider sees training load gridlines and dates under both charts", () => {
    const t = text(html);
    expect(t).toContain("(training load)");
    expect(html.match(/fitness-scale/g)?.length).toBeGreaterThan(4);
    expect(html.match(/fitness-dates-row/g)).toHaveLength(2);
    expect(t).toContain("8 Jan");
  });
  it("new Rider sees every Form zone boundary and zone name on the Form chart", () => {
    const t = text(html);
    for (const v of ["-30", "-10", "+5", "+20"]) expect(t).toContain(v);
    for (const z of [
      "Very fresh",
      "Fresh",
      "Grey zone",
      "Optimal",
      "High risk",
    ])
      expect(t).toContain(z);
  });
});

describe("Fitness day figures and Ride card", () => {
  const series = Array.from({ length: 20 }, (_, i) => ({
    ...day(i + 1),
    fitness: i + 1,
  }));
  const ride = (id: string, name: string, outdoor: boolean) => ({
    id,
    name,
    startedAt: new Date(2030, 0, 20, 8).getTime(),
    durationSeconds: 3600,
    load: 80,
    plannedLoad: null,
    outdoor,
    loadSource: "power" as const,
    averagePower: 200,
    averageHeartRate: 140,
    distanceMeters: 30000,
    powerGraph: [],
  });
  const view = (rides: ReturnType<typeof ride>[]) =>
    text(
      renderToStaticMarkup(
        <FitnessBody
          series={series}
          rides={rides}
          error={null}
          onStartRide={() => {}}
        />,
      ),
    );
  it("returning Rider sees today's figures by default and the Ride card for today", () => {
    const t = view([ride("r", "Sweet Spot", false)]);
    expect(t).toContain("Today, 2030-01-20");
    expect(t).toContain("Fitness 20.0");
    expect(t).toContain("Sweet Spot");
    expect(t).toContain("Indoor Ride, 1h00m, 30.0 km");
    expect(t).toContain("Load 80, 140 bpm average, 200 W average");
  });
  it("new Rider with no Ride that day sees no card", () => {
    expect(view([])).not.toContain("Indoor Ride");
  });
  it("a day with two Rides shows both", () => {
    const t = view([ride("a", "One", false), ride("b", "Two", true)]);
    expect(t).toContain("One");
    expect(t).toContain("Outdoor Ride");
  });
});

const keptBests = (await import("./keptBests.js").catch(() => undefined)) as
  | typeof import("./keptBests.js")
  | undefined;

describe("1347-S1 power bests across every Ride in the account", () => {
  it("1347-S1 the card shows a best from a Ride older than the range, dated that Ride", () => {
    const old: RideBests = {
      id: "old",
      startedAt: new Date(2029, 5, 15, 8).getTime(),
      bests: [null, null, 340, null],
      outdoor: false,
    };
    const t = render(20, [...bests, old]);
    expect(t).toContain("5 minutes 340 W 15 Jun 2029");
  });

  it("1347-S1 account Rides join the device bests, once each, and a failed download is left out", async () => {
    const summary = (id: string, days: number) => ({
      id,
      name: id,
      startedAt: Date.UTC(2030, 5, 1) - days * 86_400_000,
      durationSeconds: 1800,
      load: 50,
      plannedLoad: null,
      outdoor: false,
      loadSource: "power" as const,
      averagePower: 200,
      averageHeartRate: null,
      distanceMeters: null,
      powerGraph: [],
    });
    const downloads: string[] = [];
    const out = await keptBests?.loadAllBests({
      rides: [],
      accountRides: [summary("far", 200), summary("broken", 10)],
      read: async () => null,
      download: async (id) => {
        downloads.push(id);
        return null;
      },
      area: "test-1347-s1",
    });
    expect(downloads.sort()).toEqual(["broken", "far"]);
    expect(out).toEqual([]);
  });
});
