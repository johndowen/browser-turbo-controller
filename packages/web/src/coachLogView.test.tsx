import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { writeCoachLog } from "./coachLog.js";
import { CoachLog } from "./RideHistory.js";

describe("Coach log on screen", () => {
  it("shows nothing for a Ride with no log", () => {
    expect(renderToStaticMarkup(<CoachLog rideId="none" />)).toBe("");
  });
  it("lists the lines in time order and marks built-in voice moments", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    const e = { tone: "encouraging", kind: "praise", clip: "played" } as const;
    writeCoachLog("r", [
      { ...e, seconds: 90, text: "Later line", voice: "built-in" },
      { ...e, seconds: 30, text: "Early line", voice: "clip" },
    ]);
    const html = renderToStaticMarkup(<CoachLog rideId="r" />);
    expect(html.indexOf("Early line")).toBeLessThan(html.indexOf("Later line"));
    expect(html).toContain("1 in the built-in voice");
    expect(html).toContain("coach-log-built-in");
    expect(html).toContain("Only built-in voice");
  });
});
