import { describe, expect, it } from "vitest";

type Samples = readonly { ts: number; power: number; heartRate: number }[];
const core: { durabilityOf?: (s: Samples, ftp: number) => unknown } =
  await import("./index.js");
const durabilityOf = (s: Samples, ftp: number) => {
  const found = core.durabilityOf?.(s, ftp);
  const figure = found instanceof Object ? found : {};
  return {
    decoupling: "decoupling" in figure ? figure.decoupling : -1,
    threshold: "threshold" in figure ? figure.threshold : -1,
  };
};

const FTP = 276;
type Seg = readonly [minutes: number, power: number, hr: number];
const ride = (segs: readonly Seg[]) => {
  const out: { ts: number; power: number; heartRate: number }[] = [];
  let ts = 0;
  for (const [m, power, heartRate] of segs)
    for (let i = 0; i < m * 60; i++, ts += 1000)
      out.push({ ts, power, heartRate });
  return out;
};
const rising = () => {
  const out = ride([[60, 200, 130]]);
  return out.map((s, i) => ({
    ...s,
    heartRate: i < 600 ? 130 : 130 + (6 * (i - 600)) / 3000,
  }));
};

describe("1444-S1 aerobic decoupling on a long steady effort", () => {
  it("1444-S1 stores 4.4%, 0% and 2.2%", () => {
    expect(
      durabilityOf(
        ride([
          [35, 200, 130],
          [25, 200, 136],
        ]),
        FTP,
      ).decoupling,
    ).toBe(4.4);
    expect(durabilityOf(ride([[60, 200, 130]]), FTP).decoupling).toBe(0);
    expect(durabilityOf(rising(), FTP).decoupling).toBe(2.2);
  });
});

describe("1444-S2 no decoupling for a short or swinging effort", () => {
  it("1444-S2 stores none", () => {
    expect(
      durabilityOf(
        ride([
          [15, 200, 130],
          [45, 100, 120],
        ]),
        FTP,
      ).decoupling,
    ).toBeNull();
    const swing = ride(
      Array.from({ length: 60 }, (_, i): Seg => [1, i % 2 ? 230 : 170, 130]),
    );
    expect(durabilityOf(swing, FTP).decoupling).toBeNull();
  });
});

describe("1444-S3 threshold reps", () => {
  const reps = (powers: readonly number[], hrs: readonly number[]) =>
    ride([
      [10, 150, 120],
      ...powers.flatMap((p, i): Seg[] => [
        [6, p, hrs[i] ?? 160],
        [2, p, hrs[i] ?? 160],
        [4, 140, 130],
      ]),
    ]);
  it("1444-S3 stores 4 reps, 8 min, 275 W, +6 bpm and none for unequal reps", () => {
    expect(
      durabilityOf(reps([275, 275, 275, 275], [165, 167, 169, 171]), FTP)
        .threshold,
    ).toEqual({ reps: 4, minutes: 8, watts: 275, rise: 6 });
    expect(
      durabilityOf(reps([255, 285], [165, 170]), FTP).threshold,
    ).toBeNull();
  });
});

describe("1444-S4 no figure in Z5 and Z6", () => {
  it("1444-S4 stores neither", () => {
    const five = ride(
      Array.from({ length: 5 }, (): Seg[] => [
        [4, 300, 170],
        [3, 100, 120],
      ]).flat(),
    );
    const six = ride(
      Array.from({ length: 6 }, (): Seg[] => [
        [3, 350, 175],
        [3, 100, 120],
      ]).flat(),
    );
    const steady = ride([[25, 320, 170]]);
    for (const s of [five, six, steady])
      expect(durabilityOf(s, FTP)).toEqual({
        decoupling: null,
        threshold: null,
      });
  });
});
