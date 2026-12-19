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
const rides = [
  ride(-1, 0.8),
  ...Array.from({ length: 27 }, (_, i) => ride(-(i + 2), 0.05)),
];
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
const run = () =>
  suggestRides({
    today: "2030-01-16",
    ftp: 250,
    form: 10,
    plans: [],
    rides,
    library,
    outline: null,
  });

describe("1519", () => {
  it("1519-S1 the day after one hard Ride Tempo and VO2 are left out", () => {
    expect(run().map((s) => s.name)).toEqual(["Thr", "E60", "Spin"]);
  });
  it("1519-S2 each reason says easy or lighter after yesterday's hard ride", () => {
    for (const s of run())
      expect(s.reason).toBe(
        "Easy or lighter, after yesterday's hard ride. Close to your usual load of 80 for a ride like this",
      );
  });
});

describe("1521", () => {
  it("1521-S1 no suggestion is a workout ridden in the last 3 days", () => {
    const named = Array.from({ length: 28 }, (_, i) => ({
      ...ride(-(i + 1), 0.05),
      ...(i === 1 ? { name: "E90" } : i === 3 ? { name: "E110" } : {}),
    }));
    const out = suggestRides({
      today: "2030-01-16",
      ftp: 250,
      form: 10,
      plans: [],
      rides: named,
      library: [
        { name: "E100", text: "-100m 70%" },
        { name: "E90", text: "-90m 70%" },
        { name: "E110", text: "-110m 70%" },
        { name: "E60", text: "-60m 70%" },
      ],
      outline: null,
    });
    expect(out.map((s) => s.name)).toEqual(["E100", "E110", "E60"]);
  });
});
