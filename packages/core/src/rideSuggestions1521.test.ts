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
