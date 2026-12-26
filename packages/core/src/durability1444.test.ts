import { describe, expect, it } from "vitest";

type Samples = readonly { ts: number; power: number; heartRate: number }[];
const core: { durabilityOf?: (s: Samples, ftp: number | null) => unknown } =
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

type Pt = { ts: number; power: number; heartRate: number };
const build = (secs: readonly (readonly [number, number, number])[]): Pt[] => {
  const out: Pt[] = [];
  for (const [n, power, heartRate] of secs)
    for (let i = 0; i < n; i++)
      out.push({ ts: out.length * 1000, power, heartRate });
  return out;
};
interface Found {
  ftp?: number | null;
  decoupling?: number | null;
  threshold?: { reps: number; minutes: number } | null;
}
const full = (s: Pt[], ftp: number | null): Found => {
  const found: unknown = core.durabilityOf?.(s, ftp);
  return found instanceof Object ? found : {};
};
const rep = (): Pt[] =>
  Array.from({ length: 480 }, (_, i) => ({
    ts: 0,
    power: i % 15 === 7 ? 230 : 270,
    heartRate: 160,
  }));
const join = (parts: readonly (readonly Pt[])[]): Pt[] =>
  parts.flat().map((s, i) => ({ ...s, ts: i * 1000 }));

describe("1460-S1 threshold reps bridged over brief dips", () => {
  it("1460-S1 finds 3 reps of 8 minutes", () => {
    const gap = build([[180, 140, 130]]);
    const samples = join([
      build([[600, 150, 120]]),
      rep(),
      gap,
      rep(),
      gap,
      rep(),
    ]);
    const found = full(samples, FTP);
    expect(found.threshold?.reps).toBe(3);
    expect(found.threshold?.minutes).toBe(8);
  });
});

describe("1460-S2 decoupling through brief dips", () => {
  it("1460-S2 is 0 with dips below Z2", () => {
    const samples = Array.from({ length: 3600 }, (_, i) => ({
      ts: i * 1000,
      power: i % 20 === 5 ? 140 : 190,
      heartRate: 130,
    }));
    expect(durabilityOf(samples, FTP).decoupling).toBe(0);
  });
});

describe("1460-S3 breaks, joined means and the ftp key", () => {
  it("1460-S3 keeps the rules of a break, a zone and no FTP", () => {
    const a = full(
      join([
        build([[480, 275, 150]]),
        build([[120, 140, 120]]),
        build([[480, 275, 155]]),
      ]),
      FTP,
    );
    expect(a.threshold?.reps).toBe(2);
    expect(a.ftp).toBe(FTP);
    const block = Array.from({ length: 600 }, (_, i) => ({
      ts: 0,
      power: i % 20 === 9 ? 270 : 230,
      heartRate: 140,
    }));
    const b = full(join([block, build([[240, 140, 120]]), block]), FTP);
    expect(b.threshold).toBeNull();
    expect(b.ftp).toBe(FTP);
    const one = build([[600, 275, 150]]);
    for (const none of [null, 0])
      expect(full(one, none)).toEqual({
        ftp: null,
        decoupling: null,
        threshold: null,
      });
    const t =
      full(
        join([
          build([[480, 275, 150]]),
          build([[120, 140, 120]]),
          build([[480, 275, 155]]),
        ]),
        FTP,
      ).threshold ?? {};
    expect(Object.keys(t).sort()).toEqual(["minutes", "reps", "rise", "watts"]);
  });
});

describe("2075-S1 a warm-up ramp does not cancel a steady effort", () => {
  it("2075-S1 stores 5.8% and no threshold", () => {
    const steps = [124, 128, 132, 136, 140, 144, 148, 152, 156, 160];
    const got = durabilityOf(
      ride([
        ...steps.map((w): Seg => [1, w, 120]),
        [22.5, 178, 130],
        [12.5, 178, 138],
      ]),
      FTP,
    );
    expect(got.decoupling).toBe(5.8);
    expect(got.threshold).toBeNull();
  });
});

describe("2075-S2 a cool-down ramp does not cancel a steady effort", () => {
  it("2075-S2 stores 5.1%", () => {
    expect(
      durabilityOf(
        ride([
          [20, 178, 130],
          [10, 178, 137],
          [1, 160, 137],
          [1, 158, 137],
          [1, 156, 137],
        ]),
        FTP,
      ).decoupling,
    ).toBe(5.1);
  });
});

describe("2075-S3 an effort needs 20 steady minutes after the ramp", () => {
  const R: Seg[] = [
    [1, 156, 120],
    [1, 158, 120],
    [1, 160, 120],
  ];
  it("2075-S3 stores 0, none and none", () => {
    expect(durabilityOf(ride([...R, [20, 178, 130]]), FTP).decoupling).toBe(0);
    expect(
      durabilityOf(ride([...R, [19, 178, 130]]), FTP).decoupling,
    ).toBeNull();
    expect(
      durabilityOf(
        ride([...R, [15, 178, 130], [1, 156, 130], [15, 178, 138]]),
        FTP,
      ).decoupling,
    ).toBeNull();
  });
});
