import { describe, expect, it } from "vitest";
import { type SuggestionRide, suggestRides } from "./rideSuggestions.js";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2030, 0, 16 + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

describe("1523", () => {
  it("1523-S1 no suggestion repeats the main zone of a hard Ride from the last 3 days", () => {
    const rides: SuggestionRide[] = Array.from({ length: 28 }, (_, i) => ({
      date: day(-(i + 1)),
      load: 80,
      seconds: 3600,
      z4plusShare: i === 1 ? 0.6 : 0.05,
      ...(i === 1 ? { mainZone: "Z4" } : {}),
    }));
    const out = suggestRides({
      today: "2030-01-16",
      ftp: 250,
      form: 10,
      plans: [],
      rides,
      library: [
        { name: "E100", text: "-100m 70%" },
        { name: "Thr", text: "-30m 65%\n-40m 100%" },
        { name: "E60", text: "-60m 70%" },
        { name: "Spin", text: "-40m 55%" },
        { name: "E40", text: "-40m 70%" },
      ],
      outline: null,
    });
    expect(out.map((s) => s.name)).toEqual(["E100", "E60", "E40"]);
  });
});
