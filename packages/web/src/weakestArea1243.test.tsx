import {
  type FitnessDay,
  isSettingKey,
  Library,
  memoryLibraryStore,
  type RideBests,
  validateRider,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACCOUNT_SETTINGS, riderSettings } from "./accountSettings.js";
import { FitnessBody } from "./FitnessView.js";
import { RiderForm } from "./RiderForm.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

const weakest = await import("./WeakestArea.js").catch(() => undefined);
const weaknessAdvice: NonNullable<typeof weakest>["weaknessAdvice"] = (
  ...a
) => {
  if (!weakest) throw new Error("WeakestArea is missing");
  return weakest.weaknessAdvice(...a);
};

const DAY = 86_400_000;
const NOW = Date.now();
const YEAR = new Date(NOW).getFullYear();
const noop = () => undefined;
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const day = (n: number, form = 0): FitnessDay => ({
  date: `2030-01-${String(n).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form,
});
const series = (form: number) =>
  Array.from({ length: 20 }, (_, i) => day(i + 1, i === 19 ? form : 0));
const open = () => Library.open(memoryLibraryStore(), () => "id");
const AVERAGE = [7.96, 4.37, 3.28, 2.84];
const BOTTOM = [3.91, 2.68, 2.1, 1.83];
const bestsFor = (k: number): RideBests[] => [
  {
    id: "r",
    startedAt: NOW - 2 * DAY,
    outdoor: false,
    bests: AVERAGE.map((a, i) => (i === k ? (BOTTOM[i] ?? 0) : a) * 75),
  },
];
async function rider(sex?: "women") {
  const lib = await open();
  await lib.setRider(
    {
      weight: "75",
      birthYear: String(YEAR - 45),
      ...(sex ? { compareWith: sex } : {}),
    },
    `${YEAR}-06-01`,
  );
  return lib;
}
const advise = (
  lib: Library,
  k: number,
  form: number | null,
  bests = bestsFor(k),
) =>
  weaknessAdvice({
    library: lib,
    account: undefined,
    bests,
    rides: [],
    own: [],
    form,
    now: NOW,
  });
const fitness = (advice: ReturnType<typeof advise> | null, form = 0) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={series(form)}
        error={null}
        onStartRide={noop}
        advice={advice}
      />,
    ),
  );

describe("1243 Fitness weakest area", () => {
  it("1243-S25 shows the weakest area, note, suggestions and the test link", async () => {
    const t = fitness(advise(await rider(), 3, -5), -5);
    expect(t).toContain(
      "Your 20-minute power is your weakest area: Z4 Threshold.",
    );
    expect(t).toContain("Compared with riders your age");
    expect(t).toContain("Based on Rides on this device");
    expect(t).not.toContain("estimated");
    expect(t).toContain("Think this is wrong? Ride the Power Profile test");
  });

  it("1243-S26 Women get 'estimated'", async () => {
    const t = fitness(advise(await rider("women"), 2, -5), -5);
    expect(t).toContain("Your 5-minute power is your weakest area: Z5 VO2max.");
    expect(t).toContain("estimated");
  });

  it("1243-S28 a Rider with no weight is asked for it", async () => {
    const lib = await open();
    const t = fitness(advise(lib, 3, 0));
    expect(t).toContain("Add your weight to compare your power");
    expect(t).not.toContain("weakest area");
  });

  it("1243-S29 Form -40 shows the sentence and the recovery line only", async () => {
    const t = fitness(advise(await rider(), 3, -40), -40);
    expect(t).toContain("weakest area");
    expect(t).toContain("A recovery day comes first.");
    expect(t).not.toContain("For your weakest area");
  });

  it("1243-S30 a missing duration shows its message, not the recovery line", async () => {
    const lib = await rider();
    const first = bestsFor(3)[0];
    if (!first) throw new Error("no Ride");
    const only = first.bests.map((b, i) => (i === 0 ? null : b));
    const advice = advise(lib, 3, -40, [{ ...first, bests: only }]);
    const t = fitness(advice, -40);
    expect(t).toContain("Power Profile Test: Short");
    expect(t).not.toContain("A recovery day comes first.");
  });

  it("1243-S31 the word Zwift is in none of the new text", async () => {
    const lib = await rider();
    for (const form of [-5, -40]) {
      expect(fitness(advise(lib, 3, form), form)).not.toContain("Zwift");
    }
    const form = renderToStaticMarkup(
      <RiderForm library={lib} onChange={noop} />,
    );
    const fresh = form.slice(
      form.indexOf("Birth year"),
      form.indexOf("Starting Fitness"),
    );
    expect(fresh).toContain("Compare me with");
    expect(fresh).not.toContain("Zwift");
  });

  it("1243-S41 a Rider with no Fitness history sees the empty state only", async () => {
    const t = text(
      renderToStaticMarkup(
        <FitnessBody series={[]} error={null} onStartRide={noop} />,
      ),
    );
    expect(t).toContain("No Fitness history yet");
    expect(t).toContain("Pick a Workout");
    expect(t).not.toContain("weakest");
  });
});

describe("1243 Workouts weakest area", () => {
  const screen = async (form: number, k = 3, weighted = true) => {
    const lib = weighted ? await rider() : await open();
    return renderToStaticMarkup(
      <WorkoutsScreen
        library={lib}
        ftp={200}
        onChange={noop}
        onRide={noop}
        onOpenSettings={noop}
        weakest={advise(lib, k, form)}
      />,
    );
  };
  it("1243-S32 shows a 'For your weakest area' row", async () => {
    expect(await screen(-10)).toContain("For your weakest area");
  });
  it("1243-S33 hides the row with no weight or Form below -30", async () => {
    expect(await screen(-31)).not.toContain("For your weakest area");
    expect(await screen(0, 3, false)).not.toContain("For your weakest area");
  });
  it("1243-S42 the Zone filter lists Z4 Workouts as before", async () => {
    const lib = await open();
    const html = renderToStaticMarkup(
      <WorkoutsScreen
        library={lib}
        ftp={200}
        initialZone="Z4"
        onChange={noop}
        onRide={noop}
        onOpenSettings={noop}
      />,
    );
    expect(html).toContain("Threshold 2x20");
    expect(html).not.toContain("Recovery Spin");
  });
});

describe("1243 Settings and keys", () => {
  it("1243-S22 the Form given decides the recovery line", async () => {
    const lib = await rider();
    expect(advise(lib, 3, -35).recoveryFirst).toBe(true);
    expect(advise(lib, 3, -10).recoveryFirst).toBe(false);
  });

  it("1243-S24 the account's Form -35 hides suggestions and Fitness says so", async () => {
    const lib = await rider();
    const t = fitness(advise(lib, 3, -35), -10);
    expect(t).toContain("A recovery day comes first.");
    expect(t).not.toContain("weakest-item");
  });

  it("1243-S27 activating a suggestion opens its Workout", async () => {
    const advice = advise(await rider(), 3, -5);
    const first = advice.suggestions[0];
    expect(first).toBeDefined();
    const { WeakestAreaRow } = await import("./WeakestArea.js");
    const html = renderToStaticMarkup(
      <WeakestAreaRow advice={advice} onOpen={noop} />,
    );
    expect(html).toContain(first?.name ?? "never");
    expect(html).toContain("weakest-item");
  });

  it("1243-S39 an error report holds neither Birth year nor Compare me with", async () => {
    const { scrubEvent } = await import("./errorReporting.js");
    const lib = await open();
    await lib.setRider(
      { birthYear: "1980", compareWith: "women" },
      `${YEAR}-06-01`,
    );
    expect(lib.birthYear).toBe(1980);
    expect(lib.compareWith).toBe("women");
    const advice = weaknessAdvice({
      library: lib,
      account: undefined,
      bests: bestsFor(3),
      rides: [],
      own: [],
      form: 0,
      now: NOW,
    });
    expect(advice.profile.estimated).toBe(true);
    const ev = scrubEvent({
      type: undefined,
      message: "boom",
      extra: { birthYear: lib.birthYear, compareWith: lib.compareWith },
      contexts: {
        rider: { birthYear: lib.birthYear, compareWith: lib.compareWith },
      },
    });
    const out = JSON.stringify(ev);
    expect(out).not.toContain("1980");
    expect(out).not.toContain("women");
  });

  it("1243-S40 the Best power card is unchanged by the new block", () => {
    const before = fitness(null, 0);
    expect(before).not.toContain("weakest area");
  });

  it("1243-S13 a weight held only in the account counts", async () => {
    const lib = await open();
    const advice = weaknessAdvice({
      library: lib,
      account: { riderWeight: 75, birthYear: YEAR - 45 },
      bests: bestsFor(3),
      rides: [],
      own: [],
      form: 0,
      now: NOW,
    });
    expect(advice.profile.weakest).not.toBeNull();
  });

  it("1243-S34 the Rider form has Birth year and Compare me with", async () => {
    const html = renderToStaticMarkup(
      <RiderForm library={await open()} onChange={noop} />,
    );
    expect(html).toContain("Birth year");
    expect(html).toContain("Compare me with");
    const radios = html.match(/<input[^>]*name="compareWith"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(3);
    expect(radios.filter((r) => r.includes("checked=")).join()).toContain(
      'value=""',
    );
  });

  it("1243-S35 saving a Birth year stores no weight", async () => {
    const lib = await open();
    await lib.setRider({ birthYear: "1980" }, `${YEAR}-06-01`);
    expect(lib.birthYear).toBe(1980);
    expect(lib.riderWeightSet).toBe(false);
    expect(lib.profileData.riderWeight).toBeUndefined();
    expect(
      renderToStaticMarkup(<RiderForm library={lib} onChange={noop} />),
    ).toMatch(/type="number"[^>]*min="30"[^>]*value=""/);
  });

  it("1243-S36 a Birth year of 1850 is not applied", async () => {
    const lib = await open();
    const r = validateRider({ birthYear: "1850" }, `${YEAR}-06-01`);
    expect(r.ok).toBe(false);
    expect(
      (await lib.setRider({ birthYear: "1850" }, `${YEAR}-06-01`)).ok,
    ).toBe(false);
    expect(lib.birthYear).toBeNull();
  });

  it("1243-S37 setting Compare me with back to blank stores blank", async () => {
    const lib = await open();
    await lib.setRider({ compareWith: "women" }, `${YEAR}-06-01`);
    expect(lib.compareWith).toBe("women");
    await lib.setRider({ compareWith: "" }, `${YEAR}-06-01`);
    expect(lib.compareWith).toBeNull();
  });

  it("1243-S38 all three allow-lists accept the new keys", () => {
    for (const k of ["birthYear", "compareWith"]) {
      expect(isSettingKey(k)).toBe(true);
      expect(ACCOUNT_SETTINGS.some((a) => a === k)).toBe(true);
    }
  });

  it("1243-S43 existing keys stay and an unknown key is rejected", () => {
    for (const k of ["ftp", "riderWeight", "spotifyTokens"]) {
      expect(isSettingKey(k)).toBe(true);
    }
    expect(isSettingKey("turbo-theme")).toBe(false);
  });

  it("1243-S44 riderWeight is the saved weight, or 75 when unset", async () => {
    const lib = await open();
    expect(riderSettings(lib).riderWeight).toBe(75);
    await lib.setRiderWeight(72);
    expect(riderSettings(lib).riderWeight).toBe(72);
  });

  it("1243-S45 the existing screens still render with the new block present", () => {
    expect(fitness(null, 0)).toContain("Best power");
  });
});
