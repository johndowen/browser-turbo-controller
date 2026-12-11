import { describe, expect, it } from "vitest";
import {
  type AdviceInput,
  ageGroupFor,
  Library,
  memoryLibraryStore,
  powerAdvice,
  powerProfile,
  type RideBests,
  STARTER_WORKOUTS,
  type StoredWorkout,
  ZONE_SENTENCES,
} from "./index.js";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15, 12);
const YEAR = 2026;
const KG = 75;
const BOTTOM = [3.91, 2.68, 2.1, 1.83];
const AVERAGE = [7.96, 4.37, 3.28, 2.84];

const ride = (
  wkg: readonly (number | null)[],
  daysAgo = 1,
  outdoor = false,
  id = `r${daysAgo}-${wkg.join("-")}`,
): RideBests => ({
  id,
  startedAt: NOW - daysAgo * DAY,
  bests: wkg.map((w) => (w === null ? null : w * KG)),
  outdoor,
});
const base = {
  now: NOW,
  weightKg: KG,
  birthYear: YEAR - 45,
};
const man45 = (wkg: readonly (number | null)[], extra = {}) =>
  powerProfile({ ...base, bests: [ride(wkg)], ...extra });

describe("1243 power profile levels", () => {
  it("1243-S1 names the weakest duration of a man aged 45", () => {
    const p = man45([9, 4.37, 3.5, 1.83]);
    expect(p.ageGroup).toBe("40–49");
    expect(p.percentiles[1]).toBe(50);
    expect(p.percentiles[3]).toBe(10);
    expect(p.percentiles[0]).toBeGreaterThan(50);
    expect(p.percentiles[2]).toBeGreaterThan(50);
    expect(p.weakest?.seconds).toBe(1200);
  });

  it("1243-S2 each duration can be the weakest", () => {
    const weakest = [0, 1, 2, 3].map(
      (k) =>
        man45(AVERAGE.map((a, i) => (i === k ? (BOTTOM[i] ?? 0) : a))).weakest
          ?.seconds,
    );
    expect(weakest).toEqual([5, 60, 300, 1200]);
  });

  it("1243-S3 a tie goes to the shorter duration", () => {
    const p = man45([3.91, 4.37, 3.28, 1.83]);
    expect(p.percentiles[0]).toBe(p.percentiles[3]);
    expect(p.weakest?.seconds).toBe(5);
  });

  it("1243-S4 lines are extended, rounded and clamped to 1-99", () => {
    const p = man45([30, 4.37, 3.28, 1.0]);
    expect(p.percentiles[3]).toBe(1);
    expect(p.percentiles[0]).toBe(99);
  });

  it("1243-S5 halfway between average and top 10% is 70", () => {
    expect(man45([7.96, 4.37, 3.28, (2.84 + 3.89) / 2]).percentiles[3]).toBe(
      70,
    );
  });

  it("1243-S6 chooses the age group row", () => {
    expect([19, 25, 35, 45, 55, 65, 75, 85].map(ageGroupFor)).toEqual([
      "20–29",
      "20–29",
      "30–39",
      "40–49",
      "50–59",
      "60–69",
      "70–79",
      "70–79",
    ]);
  });

  it("1243-S7 blank birth year and choice compare as a man aged 30", () => {
    const p = powerProfile({
      now: NOW,
      weightKg: KG,
      bests: [ride([8.21, 4.52, 3.41, 2.93])],
    });
    expect(p.ageGroup).toBe("30–39");
    expect(p.estimated).toBe(false);
    expect(p.percentiles).toEqual([50, 50, 50, 50]);
  });

  it("1243-S8 a bad birth year counts as blank", () => {
    for (const birthYear of [1899, YEAR + 1, 1980.5]) {
      const p = powerProfile({
        ...base,
        birthYear,
        bests: [ride([8.21, 4.52, 3.41, 2.93])],
      });
      expect(p.ageGroup).toBe("30–39");
    }
  });

  it("1243-S9 a woman is compared with the men's figures times the factors", () => {
    const p = powerProfile({
      ...base,
      birthYear: YEAR - 35,
      compareWith: "women",
      bests: [ride([8.21 * 0.77, 4.52 * 0.81, 3.41 * 0.88, 2.52])],
    });
    expect(p.percentiles[3]).toBe(50);
    expect(p.percentiles[0]).toBe(50);
    expect(p.percentiles[1]).toBe(50);
    expect(p.percentiles[2]).toBe(50);
    expect(p.estimated).toBe(true);
  });

  it("1243-S10 only Rides started inside 90 days count", () => {
    const p = man45([7.96, 4.37, 3.28, 2.84], {
      bests: [
        ride([7.96, 4.37, 3.28, 3.89], 90),
        ride([7.96, 4.37, 3.28, 1.83], 89),
      ],
    });
    expect(p.percentiles[3]).toBe(10);
  });

  it("1243-S11 an imported Outdoor Ride counts", () => {
    const p = man45([], {
      bests: [ride([9, 4.37, 3.28, 2.84], 2, true)],
    });
    expect(p.percentiles[0]).toBeGreaterThan(50);
  });

  it("1243-S12 no weight gives no weakness and asks for it", () => {
    const p = man45([9, 4.37, 3.5, 1.83], { weightKg: null });
    expect(p.weakest).toBeNull();
    expect(p.needsWeight).toBe(true);
  });

  it("1243-S14 missing durations are named with their test Workout", () => {
    const p = man45([9, null, 3.5, null]);
    expect(p.weakest).toBeNull();
    expect(p.missing).toEqual([
      { label: "1 minute", test: "Power Profile Test: Short" },
      { label: "20 minutes", test: "20-Minute FTP Test" },
    ]);
  });

  it("1243-S15 no weight and a missing 5 s keeps both messages", () => {
    const p = man45([null, 4.37, 3.28, 2.84], { weightKg: null });
    expect(p.weakest).toBeNull();
    expect(p.needsWeight).toBe(true);
    expect(p.missing).toEqual([
      { label: "5 seconds", test: "Power Profile Test: Short" },
    ]);
  });
});

const own = (name: string, minutes: number, percent = 98): StoredWorkout => ({
  id: `own-${name}`,
  name,
  text: `Work\n-${minutes}m ${percent}%\n\n`,
});
const advice = (weakWkg: readonly number[], extra: Partial<AdviceInput> = {}) =>
  powerAdvice({
    ...base,
    bests: [ride(weakWkg)],
    rides: [],
    own: [],
    ftp: 200,
    thresholdHeartRate: null,
    form: 0,
    ...extra,
  });
const weak = (k: number) =>
  AVERAGE.map((a, i) => (i === k ? (BOTTOM[i] ?? 0) : a));

describe("1243 suggestions", () => {
  it("1243-S16 suggestions match the weakest zone and exclude the tests", () => {
    const zones = ["Z7", "Z6", "Z5", ["Z4", "SS"]];
    zones.forEach((z, k) => {
      const { suggestions } = advice(weak(k));
      expect(suggestions.length).toBeGreaterThan(0);
      expect(suggestions.length).toBeLessThanOrEqual(3);
      for (const s of suggestions) {
        const type = STARTER_WORKOUTS.find((w) => w.id === s.id)?.type;
        expect([z].flat()).toContain(type);
        expect([
          "Power Profile Test: Short",
          "20-Minute FTP Test",
          "Ramp Test",
        ]).not.toContain(s.name);
      }
    });
  });

  it("1243-S17 orders by closeness to the median Ride length", () => {
    const rides = [40, 60, 80, 100].map((m, i) => ({
      name: `Ride ${i}`,
      startedAt: NOW - (i + 1) * 5 * DAY,
      durationSeconds: m * 60,
    }));
    const { suggestions } = advice(weak(3), {
      rides,
      starters: [],
      own: [
        own("Fifty", 50 - 15),
        own("SixtyEight", 68 - 15),
        own("SeventyTwo", 72 - 15),
        own("Ninety", 90 - 15),
      ].map((w) => ({
        ...w,
        text: `${w.text.replace("\n\n", "")}\n\nCool\n-15m 50%\n\n`,
      })),
    });
    expect(suggestions.map((s) => s.name)).toEqual([
      "SixtyEight",
      "SeventyTwo",
      "Fifty",
    ]);
  });

  it("1243-S18 a Workout matching a Ride from the last 7 days goes last", () => {
    const filler = {
      name: "Filler",
      startedAt: NOW - 20 * DAY,
      durationSeconds: 3600,
    };
    const first = advice(weak(3), { rides: [filler] }).suggestions;
    const all = first.map((s) => s.name);
    const top = all[0] ?? "";
    const recent = advice(weak(3), {
      rides: [
        filler,
        { name: top, startedAt: NOW - 3 * DAY, durationSeconds: 3600 },
      ],
    }).suggestions.map((s) => s.name);
    expect(recent).not.toContain(top);
    const old = advice(weak(3), {
      rides: [
        filler,
        { name: top, startedAt: NOW - 10 * DAY, durationSeconds: 3600 },
      ],
    }).suggestions.map((s) => s.name);
    expect(old).toEqual(all);
  });

  it("1243-S19 why-lines join the purpose and the zone sentence", () => {
    const sentence = ZONE_SENTENCES[0] ?? "";
    const { suggestions } = advice(weak(0), { own: [own("Mine", 10, 200)] });
    const mine = suggestions.find((s) => s.source === "saved");
    for (const s of suggestions) {
      if (s.source === "saved") expect(s.why).toBe(sentence);
      else {
        const purpose = STARTER_WORKOUTS.find((w) => w.id === s.id)?.purpose;
        expect(s.why).toBe(`${purpose} ${sentence}`);
      }
    }
    expect(mine === undefined || mine.why === sentence).toBe(true);
  });

  it("1243-S20 the zone sentences are fixed", () => {
    expect(ZONE_SENTENCES[0]).toBe(
      "Short all-out efforts raise your 5-second power by training your fast-twitch muscles.",
    );
    expect(ZONE_SENTENCES).toHaveLength(4);
  });

  it("1243-S21 gives fewer when fewer match", () => {
    const { suggestions } = advice(weak(1), {
      starters: STARTER_WORKOUTS.filter(
        (w) => w.type !== "Z6" || w.name === "Power Profile Test: Short",
      ),
      own: [own("OneZ6", 10, 130)],
    });
    expect(suggestions.map((s) => s.name)).toEqual(["OneZ6"]);
  });

  it("1243-S23 a Form of exactly -30 still gives suggestions", () => {
    const a = advice(weak(3), { form: -30 });
    expect(a.recoveryFirst).toBe(false);
    expect(a.suggestions.length).toBeGreaterThan(0);
  });

  it("1243-S22 Form below -30 gives no suggestions", () => {
    const low = advice(weak(3), { form: -30.4 });
    expect(low.suggestions).toEqual([]);
    expect(low.recoveryFirst).toBe(true);
    expect(advice(weak(3), { form: -30 }).suggestions.length).toBeGreaterThan(
      0,
    );
  });
});

describe("1243 Rider settings in the library", () => {
  it("1243-S35 stores a Birth year and choice without a weight", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "id");
    expect(lib.wPrime).toBeGreaterThan(0);
    await lib.setRider(
      { birthYear: "1980", compareWith: "women" },
      "2026-06-01",
    );
    expect(lib.birthYear).toBe(1980);
    expect(lib.compareWith).toBe("women");
    expect(lib.riderWeightSet).toBe(false);
  });
});
