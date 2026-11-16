import type { RideSummary } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DuplicateNote } from "./RideHistory.js";

const ride = (
  id: string,
  startedAt: number,
  twins: string[] = [],
): RideSummary => ({
  id,
  name: "Sweet",
  startedAt,
  durationSeconds: 3600,
  load: 80,
  plannedLoad: null,
  outdoor: false,
  loadSource: "power",
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
  possibleDuplicateOf: twins,
});
const a = ride("a", new Date(2026, 10, 3, 8).getTime(), ["b"]);
const b = ride("b", new Date(2026, 10, 3, 19).getTime(), ["a"]);

describe("possible duplicate Ride", () => {
  it("tells the Rider a flagged Ride is a possible duplicate and that both are kept", () => {
    const html = renderToStaticMarkup(
      <DuplicateNote ride={a} rides={[a, b]} />,
    );
    expect(html).toContain("Possible duplicate of");
    expect(html).toContain(new Date(b.startedAt).toLocaleString());
    expect(html).toContain("Both are kept");
  });
  it("shows nothing for a Ride that is not flagged", () => {
    expect(
      renderToStaticMarkup(
        <DuplicateNote ride={ride("c", 1)} rides={[a, b]} />,
      ),
    ).toBe("");
  });
});
