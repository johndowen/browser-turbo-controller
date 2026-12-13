import type { TrainingBaseline } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { readGoal, setFtpGoal, writeGoal } from "./ftpGoal.js";
import { GoalWeekLabel } from "./GoalWeekLabel.js";

const wk = (start: string, load: number) => ({
  start,
  load,
  zones: [60, 60, 60, 60, 60, 60, 60],
  bands: { z1z2: 120, z3: 60, z4plus: 180 },
  noPower: 0,
  notAvailable: 0,
});
const baseline = (loads: number[]): TrainingBaseline => ({
  hasFtp: true,
  weeks: [...loads, 100].map((l, i) => wk(`w${i}`, l)),
  total: wk("total", 0),
});
const set = (o: {
  ftp?: number | null;
  target?: number;
  weeks?: number;
  loads?: number[];
}) =>
  setFtpGoal({
    ftp: o.ftp === undefined ? 276 : o.ftp,
    targetFtp: o.target ?? 290,
    weeks: o.weeks ?? 8,
    baseline: baseline(o.loads ?? [500, 500, 500, 500]),
    fitness: 50,
    today: "2026-12-13",
  });
const label = (start: string) =>
  renderToStaticMarkup(<GoalWeekLabel weekStart={start} />).replace(
    /<[^>]+>/g,
    "",
  );

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
});

it("1281-S7 with no FTP no goal is saved and Fitness says to set FTP first", () => {
  const r = set({ ftp: null });
  expect(r.ok).toBe(false);
  expect(!r.ok && r.message).toMatch(/Set your FTP first/);
  expect(readGoal()).toBeNull();
});

it("1281-S10 the goal survives a reload and each week shows its label", () => {
  expect(set({}).ok).toBe(true);
  const saved = readGoal();
  expect(saved?.outline).toHaveLength(8);
  expect(label("2026-12-14")).toMatch(/Goal week 1: target load \d+ · build/);
  expect(label("2027-01-04")).toMatch(/recovery with retest/);
  expect(label("2026-12-07")).toBe("");
});

it("1281-S11 a new goal replaces the old one and clearing removes the labels", () => {
  set({});
  set({ weeks: 12 });
  expect(readGoal()?.outline).toHaveLength(12);
  expect(label("2027-02-22")).toMatch(/Goal week 11/);
  writeGoal(null);
  expect(readGoal()).toBeNull();
  expect(label("2026-12-14")).toBe("");
});

it("1281-S12 retest weeks are marked and no workout is planned", () => {
  set({});
  const w = readGoal()?.outline[3];
  expect(w?.emphasis).toBe("recovery with retest");
  expect(w?.retest).toBe(true);
  expect(localStorage.getItem("turbo.plans")).toBeNull();
});
