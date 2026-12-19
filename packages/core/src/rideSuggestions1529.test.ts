import { describe, expect, it } from "vitest";
import type { SuggestionInput, SuggestionRide } from "./rideSuggestions.js";
import * as mod from "./rideSuggestions.js";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (o: number) => {
  const d = new Date(2030, 0, 16 + o);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const ride = (
  o: number,
  load = 80,
  z4 = 0.05,
  name?: string,
): SuggestionRide => ({
  date: day(o),
  load,
  seconds: 3600,
  z4plusShare: z4,
  ...(name ? { name } : {}),
});
const fill = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ride(-(from + i)));
const outline: SuggestionInput["outline"] = [
  {
    week: 1,
    start: "2030-01-14",
    targetLoad: 500,
    emphasis: "build",
    retest: false,
    z4plusShare: 0.05,
  },
];
const tempo = {
  date: "2030-01-16",
  name: "Tempo",
  text: "-75m 85%",
  load: null,
};
const input = (rides: SuggestionRide[], plan = tempo): SuggestionInput => ({
  today: "2030-01-16",
  ftp: 250,
  form: 10,
  plans: [plan],
  rides,
  library: [],
  outline,
});

describe("1529", () => {
  it("1529-S1 a hard ride yesterday holds back today's Tempo", () => {
    const i = input([ride(-1, 80, 0.8), ...fill(2, 28)]);
    expect(mod.heldPlanReason?.(i)).toBe(
      "Not suggested: too hard after yesterday's hard ride",
    );
    expect(mod.suggestRides(i)).toEqual([]);
  });
  it("1529-S2 a ride of the same name holds it back", () => {
    const i = input([ride(-1), ride(-2, 80, 0.05, "Tempo"), ...fill(3, 28)]);
    expect(mod.heldPlanReason?.(i)).toBe(
      "Not suggested: you rode Tempo in the last 3 days",
    );
  });
  it("1529-S3 the 4-day load holds it back", () => {
    const e110 = {
      date: "2030-01-16",
      name: "E110",
      text: "-110m 70%",
      load: null,
    };
    const i = input(
      [ride(-1, 110), ride(-2, 110), ride(-3, 110), ...fill(4, 28)],
      e110,
    );
    expect(mod.heldPlanReason?.(i)).toBe(
      "Not suggested: it would take your last 4 days over your usual load",
    );
  });
  it("1529-S4 nothing holds it back", () => {
    const i = input(fill(1, 28));
    expect(mod.heldPlanReason?.(i)).toBeNull();
    const out = mod.suggestRides(i);
    expect(out.map((s) => [s.name, s.reason])).toEqual([
      ["Tempo", "Planned for today"],
    ]);
  });
});
