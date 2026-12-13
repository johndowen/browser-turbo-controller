import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FtpGoalCard } from "./FtpGoalCard.js";
import {
  proposeFtpForRide,
  readGoal,
  setFtpGoal,
  setTestMinutes,
  testWorkouts,
} from "./ftpGoal.js";

const wk = (start: string) => ({
  start,
  load: 500,
  zones: [60, 60, 60, 60, 60, 60, 60],
  bands: { z1z2: 120, z3: 60, z4plus: 180 },
  noPower: 0,
  notAvailable: 0,
});
const baseline = {
  hasFtp: true,
  weeks: [500, 500, 500, 500, 100].map((_, i) => wk(`w${i}`)),
  total: wk("total"),
};
const set = (weeks: number) =>
  setFtpGoal({
    ftp: 276,
    targetFtp: 290,
    weeks,
    baseline,
    fitness: 50,
    today: "2026-12-13",
  });
const saved = () => {
  const g = readGoal();
  if (!g) throw new Error("no goal");
  return g;
};
const at = (w: number, s: number) => Array(s).fill(w);
const card = (ftp: number, proposal: number | null = null) =>
  renderToStaticMarkup(
    <FtpGoalCard
      ftp={ftp}
      baseline={baseline}
      fitness={50}
      today="2026-12-13"
      proposal={proposal}
    />,
  );

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
});

describe("1318-S2 the FTP test ends each block", () => {
  it("1318-S2 tests are on the last day of weeks 4 and 8, or 4 and 6", () => {
    set(8);
    expect(testWorkouts(saved()).map((t) => t.date)).toEqual([
      "2027-01-10",
      "2027-02-07",
    ]);
    set(6);
    expect(testWorkouts(saved())).toHaveLength(2);
    expect(testWorkouts(saved())[1]?.date).toBe("2027-01-24");
  });
  it("1318-S2 the length defaults to 8, survives a reload and sets the effort", () => {
    set(8);
    expect(testWorkouts(saved())[0]?.minutes).toBe(8);
    setTestMinutes(12);
    const t = testWorkouts(saved());
    expect(t[1]?.minutes).toBe(12);
    expect(t[1]?.text).toContain("-12m 100%");
    expect(card(276)).toContain("12 minutes");
  });
  it("1318-S2 an 8-minute test at 315 W offers 284 W; other Rides offer none", () => {
    set(8);
    const goal = readGoal();
    expect(
      proposeFtpForRide(goal, "2027-01-10", [...at(150, 600), ...at(315, 480)]),
    ).toBe(284);
    expect(
      proposeFtpForRide(goal, "2027-01-11", [
        ...at(150, 600),
        ...at(315, 1200),
      ]),
    ).toBeNull();
    expect(proposeFtpForRide(null, "2027-01-10", at(315, 2000))).toBeNull();
  });
  it("1318-S2 the card offers accept or keep and shows progress", () => {
    set(8);
    expect(card(276, 284)).toContain("Use 284 W");
    expect(card(276, 284)).toContain("Keep my FTP");
    expect(card(276)).toContain("276 W of 290 W");
    expect(card(284)).toContain("284 W of 290 W");
  });
});
