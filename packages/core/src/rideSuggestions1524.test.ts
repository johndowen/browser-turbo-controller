import { describe, expect, it } from "vitest";
import { type SuggestionRide, suggestRides } from "./rideSuggestions.js";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2030, 0, 16 + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const ride = (off: number, load: number, z4 = 0.05): SuggestionRide => ({
  date: day(off),
  load,
  seconds: 3600,
  z4plusShare: z4,
});
const base = {
  today: "2030-01-16",
  ftp: 250,
  form: 10,
  plans: [],
  outline: null,
};

describe("1524", () => {
  it("1524-S1 the last 4 days of riding stay within the usual 4-day load plus 20%", () => {
    const rides = Array.from({ length: 28 }, (_, i) =>
      ride(-(i + 1), i < 3 ? 110 : 80),
    );
    const out = suggestRides({
      ...base,
      rides,
      library: [
        { name: "E100", text: "-100m 70%" },
        { name: "Thr", text: "-30m 65%\n-40m 100%" },
        { name: "E60", text: "-60m 70%" },
        { name: "Spin", text: "-40m 55%" },
        { name: "E40", text: "-40m 70%" },
      ],
    });
    expect(out.map((s) => s.name)).toEqual(["E60", "E40", "Spin"]);
  });

  it("1524-S2 two hard days in a row leave only a ride that fits the 4-day load", () => {
    const rides = [
      ride(-1, 150, 0),
      ride(-2, 114, 0.8),
      ...Array.from({ length: 26 }, (_, i) => ride(-(i + 3), 76, 0)),
    ];
    const out = suggestRides({
      ...base,
      rides,
      library: [
        { name: "Thr", text: "-30m 65%\n-40m 100%" },
        { name: "Tempo", text: "-60m 85%" },
        { name: "E60", text: "-60m 70%" },
        { name: "E70", text: "-70m 70%" },
        { name: "Spin", text: "-40m 55%" },
        { name: "E110", text: "-110m 70%" },
      ],
    });
    expect(out.map((s) => s.name)).toEqual(["Spin"]);
    expect(out[0]?.reason).toContain("two hard days in a row");
  });
});
