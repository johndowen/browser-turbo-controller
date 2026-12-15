import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DATA_LAYER, dataLayerProblems } from "./dataLayer.mjs";
import { expect } from "./expectShim.mjs";
import { projectChecks } from "./projectLayer.mjs";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = {
  list: (d) => walk(d),
  read: (f) => readFileSync(f, "utf8"),
};

describe("981-S1 only the data layer touches Ride storage and the Ride API", () => {
  it("981-S1 the data-layer check passes on this repository", () => {
    const check = projectChecks.find((c) => c.name === "data-layer");
    expect(check?.run(ctx)).toEqual([]);
  });
});

describe("981-S2 a screen that reads Ride Files directly", () => {
  it("981-S2 fails and names the file and what it touched", () => {
    const problems = dataLayerProblems([
      [
        "packages/web/src/NewScreen.tsx",
        `const s = await indexedDbRideFileStore();`,
      ],
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("packages/web/src/NewScreen.tsx:1");
    expect(problems[0]).toContain("Ride File store");
  });
});

describe("981-S3 the data layer is a list", () => {
  it("981-S3 a file added to the list may touch Ride storage", () => {
    const files = [
      ["packages/web/src/workoutsStore.ts", `const k = "rideLines";`],
    ];
    expect(dataLayerProblems(files)).toHaveLength(1);
    expect(
      dataLayerProblems(files, [
        ...DATA_LAYER,
        "packages/web/src/workoutsStore.ts",
      ]),
    ).toEqual([]);
  });
});
