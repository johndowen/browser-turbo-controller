import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dataLayerProblems } from "./dataLayer.mjs";

const source =
  "export function SampleScreen({ rideFiles }: { rideFiles: RideFileStore }) { return null; }";
const text = (f) => readFileSync(f, "utf8");

describe("1485-S1 a screen that takes a Ride File store", () => {
  it("1485-S1 fails for a screen and passes RideScreen and waitingRides", () => {
    const problems = dataLayerProblems([
      ["packages/web/src/SampleScreen.tsx", source],
      ["packages/web/src/RideScreen.tsx", source],
      ["packages/web/src/waitingRides.ts", source],
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("packages/web/src/SampleScreen.tsx:1");
    expect(problems[0]).toContain("takes a Ride File store");
  });
});

describe("1485-S2 the rule is recorded", () => {
  it("1485-S2 the ledger, owner rules and CLAUDE.md carry it", () => {
    const ledger = JSON.parse(text("scripts/checks/guardrails.json"));
    const entries = ledger;
    const entry = entries.find(
      (e) =>
        e.name ===
        "A screen never takes a Ride File store; it reads Rides through the waiting-Rides reader and changes them through Ride commands",
    );
    expect(entry.kind).toBe("mechanical");
    expect(entry.check).toBe("data-layer");
    expect(entry.incident).toContain("#1398");
    expect(entry.incident).toContain(
      "scripts/checks/rideFileScreens1485.test.mjs",
    );
    const line =
      "After a Ride is uploaded, the app never reads its Ride File; everything comes from the database";
    expect(text("docs/owner-rules.md")).toContain(line);
    expect(text("CLAUDE.md")).toContain(line);
  });
});
