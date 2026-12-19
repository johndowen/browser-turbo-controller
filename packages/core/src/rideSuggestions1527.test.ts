import { describe, expect, it } from "vitest";
import { type SuggestionRide, suggestRides } from "./rideSuggestions.js";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2030, 0, 16 + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const ride = (offset: number, z4: number): SuggestionRide => ({
  date: day(offset),
  load: 80,
  seconds: 3600,
  z4plusShare: z4,
});
const library = [
  {
    name: "Thr",
    text: "-10m 55%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-5m 50%",
  },
  { name: "Tempo", text: "-75m 85%" },
  {
    name: "VO2",
    text: "-15m 55%\n-5m 115%\n-5m 50%\n-5m 115%\n-5m 50%\n-5m 115%\n-10m 50%",
  },
  { name: "E60", text: "-60m 70%" },
  { name: "Spin", text: "-40m 55%" },
];

const run = (rides: SuggestionRide[]) =>
  suggestRides({
    today: "2030-01-16",
    ftp: 250,
    form: 10,
    plans: [],
    rides,
    library,
    outline: null,
  });
const rest = (from: number): SuggestionRide[] =>
  Array.from({ length: 28 - from }, (_, i) => ride(-(i + from + 1), 0.05));
const hard = (offset: number, zone: string): SuggestionRide => ({
  ...ride(offset, 0.8),
  mainZone: zone,
});
const tail = " Close to your usual load of 80 for a ride like this";

describe("1527", () => {
  it("1527-S1 yesterday's hard Ride names its main zone", () => {
    const out = run([hard(-1, "Z4"), ...rest(1)]);
    expect(out.map((s) => s.name)).toEqual(["VO2", "E60", "Spin"]);
    for (const s of out)
      expect(s.reason).toBe(
        `Easy or lighter, after yesterday's Threshold ride.${tail}`,
      );
  });
  it("1527-S2 a hard Ride 2 days ago is named with how long ago", () => {
    const out = run([ride(-1, 0.05), hard(-2, "Z4"), ...rest(2)]);
    expect(out.map((s) => s.name)).toEqual(["Tempo", "VO2", "E60"]);
    for (const s of out)
      expect(s.reason).toBe(`2 days after your last Threshold ride.${tail}`);
  });
  it("1527-S3 a hard Ride 3 days ago is named with how long ago", () => {
    const out = run([
      ride(-1, 0.05),
      ride(-2, 0.05),
      hard(-3, "Z5"),
      ...rest(3),
    ]);
    expect(out.map((s) => s.name)).toEqual(["Thr", "Tempo", "E60"]);
    for (const s of out)
      expect(s.reason).toBe(`3 days after your last VO2max ride.${tail}`);
  });
});
