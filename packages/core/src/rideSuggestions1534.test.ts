import { describe, expect, it } from "vitest";
import {
  heldPlanReason,
  type SuggestionInput,
  type SuggestionRide,
  suggestRides,
} from "./rideSuggestions.js";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (o: number) => {
  const d = new Date(2030, 0, 16 + o);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const rides: SuggestionRide[] = Array.from({ length: 28 }, (_, i) => ({
  date: day(-(i + 1)),
  load: 80,
  seconds: 3600,
  z4plusShare: 0.05,
}));
const sprintsText = `-10m 55%\n${"-2m 135%\n-1m 50%\n".repeat(7)}-2m 135%\n-1m 50%\n-10m 50%`;
const library = [
  { name: "Sprints", text: sprintsText },
  { name: "Tempo", text: "-75m 85%" },
  { name: "E60", text: "-60m 70%" },
  { name: "Spin", text: "-40m 55%" },
  {
    name: "Thr",
    text: "-10m 55%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-5m 50%",
  },
];
const base: SuggestionInput = {
  today: "2030-01-16",
  ftp: 250,
  form: 10,
  plans: [],
  rides,
  library,
  outline: null,
};
const pairs = (i: SuggestionInput) =>
  suggestRides(i).map((s) => [s.name, s.reason]);

describe("1534", () => {
  it("1534-S1 in Base, sprint and anaerobic work gives way to endurance or tempo", () => {
    expect(pairs({ ...base, phase: "base" })).toEqual([
      ["Thr", "Base: Close to your usual load of 80 for a ride like this"],
      ["Tempo", "Base: top-end work waits for the build"],
      ["E60", "Base: Close to your usual load of 80 for a ride like this"],
    ]);
    expect(pairs({ ...base, phase: "build" })).toEqual([
      ["Sprints", "Build: Close to your usual load of 80 for a ride like this"],
      ["Thr", "Build: Close to your usual load of 80 for a ride like this"],
      ["Tempo", "Build: Close to your usual load of 80 for a ride like this"],
    ]);
  });
  it("1534-S2 in Base, a planned sprint session is held back and named", () => {
    const i: SuggestionInput = {
      ...base,
      phase: "base",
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
      plans: [
        { date: "2030-01-16", name: "Sprints", text: sprintsText, load: null },
      ],
    };
    expect(heldPlanReason(i)).toBe(
      "Not suggested: top-end work waits for the build",
    );
    expect(suggestRides(i).map((s) => s.name)).toEqual(["Thr", "Tempo", "E60"]);
  });
});

describe("1571 peak phase", () => {
  it("1571-S2 in Peak, only lighter rides are suggested and name the goal", () => {
    expect(pairs({ ...base, phase: "peak", peakGoal: "Summer peak" })).toEqual([
      ["E60", "Peak: keeping fresh for Summer peak"],
      ["Spin", "Peak: keeping fresh for Summer peak"],
    ]);
    expect(
      suggestRides({ ...base, phase: "build" }).map((s) => s.name),
    ).toEqual(["Sprints", "Thr", "Tempo"]);
  });
  it("1571-S3 in Peak, a planned Tempo is held back and names the goal", () => {
    const i: SuggestionInput = {
      ...base,
      phase: "peak",
      peakGoal: "Summer peak",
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
      plans: [
        { date: "2030-01-16", name: "Tempo", text: "-75m 85%", load: null },
      ],
    };
    expect(heldPlanReason(i)).toBe(
      "Not suggested: too much load before Summer peak",
    );
  });
});

describe("1679", () => {
  const hardYesterday: SuggestionInput = {
    ...base,
    rides: rides.map((r) =>
      r.date === "2030-01-15" ? { ...r, load: 160 } : r,
    ),
  };
  const easy =
    "Easy or lighter, after yesterday's hard ride. Close to your usual load of 80 for a ride like this";
  it("1679-S1 race season after a hard day suggests only easy rides", () => {
    expect(pairs({ ...hardYesterday, phase: "race season" })).toEqual([
      ["E60", `Race season: ${easy}`],
      ["Spin", `Race season: ${easy}`],
    ]);
    expect(
      suggestRides({ ...hardYesterday, phase: "build" }).map((s) => s.name),
    ).toEqual(["Thr", "E60", "Spin"]);
  });
  it("1679-S2 a planned Thr is held back the day after a hard ride in race season", () => {
    const i: SuggestionInput = {
      ...hardYesterday,
      phase: "race season",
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
      plans: [
        {
          date: "2030-01-16",
          name: "Thr",
          text: library[4]?.text ?? "",
          load: null,
        },
      ],
    };
    expect(heldPlanReason(i)).toBe(
      "Not suggested: in race season, the day after a hard ride is easy",
    );
  });
  it("1679-S3 without a hard day race season is open, and a hard day keeps zones low", () => {
    expect(
      suggestRides({ ...base, phase: "race season" }).map((s) => s.name),
    ).toEqual(["Sprints", "Thr", "Tempo"]);
    const zones = suggestRides({
      ...hardYesterday,
      phase: "race season",
    }).map((s) => s.mainZone.id);
    expect(zones.length).toBeGreaterThan(0);
    for (const z of zones) expect(["Z1", "Z2"]).toContain(z);
  });
});

describe("1682", () => {
  const withE50 = {
    ...base,
    library: [...library, { name: "E50", text: "-50m 72%" }],
  };
  const hold = "Hold: about 50 a day keeps your Fitness near 50";
  it("1682-S1 in Hold, rides sit near the Fitness to hold", () => {
    expect(pairs({ ...withE50, phase: "hold", holdFitness: 50 })).toEqual([
      ["E60", hold],
      ["Thr", hold],
      ["Sprints", hold],
    ]);
  });
  it("1682-S2 Hold needs a Fitness to hold and covers different zones", () => {
    const names = (i: SuggestionInput) => suggestRides(i).map((s) => s.name);
    const usual = ["Sprints", "Thr", "Tempo"];
    expect(names({ ...withE50, phase: "hold" })).toEqual(usual);
    expect(names({ ...withE50, phase: "build", holdFitness: 50 })).toEqual(
      usual,
    );
    const held = suggestRides({ ...withE50, phase: "hold", holdFitness: 50 });
    expect(held.map((s) => s.name)).toContain("E60");
    expect(held.map((s) => s.name)).not.toContain("E50");
    expect(new Set(held.map((s) => s.mainZone.id)).size).toBe(3);
  });
});

describe("1685", () => {
  const openers = {
    name: "Openers",
    text: "-15m 55%\n-1m 120%\n-2m 50%\n-1m 120%\n-2m 50%\n-1m 120%\n-8m 50%",
  };
  const withOpeners: SuggestionInput = {
    ...base,
    library: [...library, openers],
  };
  const peak = "Peak: keeping fresh for Summer peak";
  it("1685-S1 in Peak, a short sharp ride comes first, ahead of the easy rides", () => {
    expect(
      suggestRides({
        ...withOpeners,
        phase: "peak",
        peakGoal: "Summer peak",
      }).map((s) => [s.name, s.mainZone.id, s.reason]),
    ).toEqual([
      ["Openers", "Z5", peak],
      ["E60", "Z2", peak],
      ["Spin", "Z1", peak],
    ]);
    expect(
      suggestRides({ ...withOpeners, phase: "build" }).map((s) => s.name),
    ).toEqual(["Sprints", "Thr", "Tempo"]);
  });
  it("1685-S2 a planned short sharp ride is not held back in Peak", () => {
    const i: SuggestionInput = {
      ...withOpeners,
      phase: "peak",
      peakGoal: "Summer peak",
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
      plans: [{ date: "2030-01-16", ...openers, load: null }],
    };
    expect(heldPlanReason(i)).toBeNull();
    const out = suggestRides(i);
    expect(out.map((s) => s.name)).toEqual(["Openers", "E60", "Spin"]);
    expect(out[0]?.reason).toBe(peak);
  });

  const usual = "Close to your usual load of 80 for a ride like this";
  it("1802-S1 in Build the weakest area comes first and Build leads each reason", () => {
    expect(pairs({ ...base, phase: "build", weakZone: "Z4" })).toEqual([
      ["Thr", "Build: Your weakest area, Z4 Threshold"],
      ["Sprints", `Build: ${usual}`],
      ["Tempo", `Build: ${usual}`],
    ]);
    expect(pairs({ ...base, weakZone: "Z4" })).toEqual([
      ["Sprints", usual],
      ["Thr", usual],
      ["Tempo", usual],
    ]);
  });
  it("1802-S2 top-end work can be the weakest area in Build and not in Base", () => {
    const slow = {
      ...base,
      library: library.map((w) =>
        w.name === "Sprints" ? { ...w, text: `-30m 55%\n${w.text}` } : w,
      ),
    };
    expect(
      suggestRides({ ...slow, phase: "build" }).map((s) => s.name),
    ).toEqual(["Thr", "Tempo", "Sprints"]);
    expect(pairs({ ...slow, phase: "build", weakZone: "Z6" })).toEqual([
      ["Sprints", "Build: Your weakest area, Z6 Anaerobic"],
      ["Thr", `Build: ${usual}`],
      ["Tempo", `Build: ${usual}`],
    ]);
    expect(
      suggestRides({ ...slow, phase: "base", weakZone: "Z6" }).map(
        (s) => s.name,
      ),
    ).not.toContain("Sprints");
  });
});

describe("1815 every reason names its phase", () => {
  const close = "Close to your usual load of 80 for a ride like this";
  const hard = {
    ...base,
    rides: rides.map((r) =>
      r.date === "2030-01-15" ? { ...r, load: 160 } : r,
    ),
  };
  const easyAfter = `Easy or lighter, after yesterday's hard ride. ${close}`;
  const week = [
    {
      week: 1,
      start: "2030-01-14",
      targetLoad: 500,
      emphasis: "build" as const,
      retest: false,
      z4plusShare: 0.05,
    },
  ];
  it("1815-S1 Race season leads each reason", () => {
    expect(pairs({ ...hard, phase: "race season" })).toEqual([
      ["E60", `Race season: ${easyAfter}`],
      ["Spin", `Race season: ${easyAfter}`],
    ]);
    expect(pairs({ ...base, phase: "race season" })).toEqual([
      ["Sprints", `Race season: ${close}`],
      ["Thr", `Race season: ${close}`],
      ["Tempo", `Race season: ${close}`],
    ]);
    expect(pairs(hard)).toEqual([
      ["Thr", easyAfter],
      ["E60", easyAfter],
      ["Spin", easyAfter],
    ]);
  });
  it("1815-S2 Build leads each reason once", () => {
    expect(pairs({ ...base, phase: "build" })).toEqual([
      ["Sprints", `Build: ${close}`],
      ["Thr", `Build: ${close}`],
      ["Tempo", `Build: ${close}`],
    ]);
    const planned = suggestRides({
      ...base,
      phase: "build",
      weakZone: "Z4",
      outline: week,
      plans: [
        { date: "2030-01-16", name: "E60", text: "-60m 70%", load: null },
      ],
    });
    expect([planned[0]?.name, planned[0]?.reason]).toEqual([
      "E60",
      "Build: Planned for today",
    ]);
    expect(pairs({ ...hard, phase: "build", weakZone: "Z2" })).toEqual([
      [
        "E60",
        "Build: Easy or lighter, after yesterday's hard ride. Your weakest area, Z2 Endurance",
      ],
      ["Thr", `Build: ${easyAfter}`],
      ["Spin", `Build: ${easyAfter}`],
    ]);
  });
  it("1815-S3 Base and Hold lead each reason", () => {
    expect(pairs({ ...base, phase: "base" })).toEqual([
      ["Thr", `Base: ${close}`],
      ["Tempo", "Base: top-end work waits for the build"],
      ["E60", `Base: ${close}`],
    ]);
    const plannedTempo = {
      ...base,
      library: [...library, { name: "E50", text: "-50m 72%" }],
      outline: week,
      plans: [
        { date: "2030-01-16", name: "Tempo", text: "-75m 85%", load: null },
      ],
    };
    const hold = "Hold: about 50 a day keeps your Fitness near 50";
    expect(pairs({ ...plannedTempo, phase: "hold", holdFitness: 50 })).toEqual([
      ["Tempo", "Hold: Planned for today"],
      ["E60", hold],
      ["Thr", hold],
    ]);
    expect(pairs(plannedTempo)[0]).toEqual(["Tempo", "Planned for today"]);
  });
});
