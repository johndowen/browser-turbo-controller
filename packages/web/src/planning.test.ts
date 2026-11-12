import { Library, memoryLibraryStore } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { movePlanTo, planDuration, planOnDate } from "./planning.js";
import { present } from "./testing/present.js";

const TEXT = "-30m 90%";
const open = async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  return library;
};
const yes = async () => true;
const no = async () => false;

describe("planning a Workout", () => {
  it("plans one of the Rider's Workouts and a Starter Workout without saving it", async () => {
    const library = await open();
    const a = await planOnDate(
      library,
      "2030-01-02",
      { kind: "saved", name: "Mine", text: TEXT },
      yes,
    );
    expect(a.ok).toBe(true);
    const b = await planOnDate(
      library,
      "2030-01-03",
      { kind: "starter", id: "nope" },
      yes,
    );
    expect(b.ok).toBe(false);
    expect(library.plans.map((p) => p.date)).toEqual(["2030-01-02"]);
    expect(library.plans[0]?.load).toBeGreaterThan(0);
    expect(planDuration(present(library.plans[0], "the planned Workout"))).toBe(
      30 * 60,
    );
  });

  it("asks before replacing, and keeps the plan when declined", async () => {
    const library = await open();
    const src = (name: string) => ({
      kind: "saved" as const,
      name,
      text: TEXT,
    });
    await planOnDate(library, "2030-01-02", src("First"), yes);
    const asked: string[] = [];
    const declined = await planOnDate(
      library,
      "2030-01-02",
      src("Second"),
      async (m) => {
        asked.push(m);
        return false;
      },
    );
    expect(declined).toMatchObject({ ok: false, cancelled: true });
    expect(asked[0]).toContain("First");
    expect(library.plans[0]?.name).toBe("First");
    await planOnDate(library, "2030-01-02", src("Second"), yes);
    expect(library.plans.map((p) => p.name)).toEqual(["Second"]);
  });

  it("moves a plan, asking before replacing the target, and removes a plan", async () => {
    const library = await open();
    const src = (name: string) => ({
      kind: "saved" as const,
      name,
      text: TEXT,
    });
    await planOnDate(library, "2030-01-02", src("A"), yes);
    await planOnDate(library, "2030-01-05", src("B"), yes);
    expect((await movePlanTo(library, "2030-01-02", "2030-01-09", no)).ok).toBe(
      true,
    );
    expect(library.plans.map((p) => p.date)).toEqual([
      "2030-01-05",
      "2030-01-09",
    ]);
    const declined = await movePlanTo(library, "2030-01-09", "2030-01-05", no);
    expect(declined).toMatchObject({ ok: false, cancelled: true });
    expect(library.plans).toHaveLength(2);
    await movePlanTo(library, "2030-01-09", "2030-01-05", yes);
    expect(library.plans.map((p) => p.name)).toEqual(["A"]);
    await library.removePlan("2030-01-05");
    expect(library.plans).toHaveLength(0);
  });
});
