import { stripComments } from "@johndowen/software-factory/checks/comments";

export const DATA_LAYER = [
  "packages/core/src/ridesModule.ts",
  "packages/core/src/recordsRideAdapter.ts",
  "packages/core/src/rideServerAdapter.ts",
  "packages/core/src/index.ts",
  "packages/web/src/ridesSync.ts",
  "packages/web/src/storage.ts",
  "packages/web/src/takeover.ts",
  "packages/web/src/App.tsx",
];

const RIDE_TOUCHES = [
  { pattern: /\bindexedDbRideFileStore\b/, what: "the Ride File store" },
  {
    pattern: /["'`]rideLines["'`]|\bRIDE_LINES\b/,
    what: "the rideLines store",
  },
  { pattern: /\brecordsRideAdapter\b/, what: "the records API Ride adapter" },
  { pattern: /\brideServerAdapter\b/, what: "the Ride server adapter" },
  { pattern: /\bcreateRidesModule\b/, what: "the Rides module" },
  { pattern: /\/api\/records-rides/, what: "the records API for Rides" },
];

const SCREEN = /^packages\/web\/src\/[^/]+\.tsx$/;
const SCREEN_EXEMPT = ["packages/web/src/RideScreen.tsx"];

export function dataLayerProblems(files, layer = DATA_LAYER) {
  const problems = [];
  for (const [file, source] of files) {
    if (layer.includes(file) || /\.test\.tsx?$/.test(file)) continue;
    const code = stripComments(file, source);
    if (SCREEN.test(file) && !SCREEN_EXEMPT.includes(file)) {
      code.split("\n").forEach((line, index) => {
        if (/\bRideFileStore\b/.test(line)) {
          problems.push(
            `${file}:${index + 1} takes a Ride File store; a screen reads Rides through the waiting-Rides reader and changes them through Ride commands`,
          );
        }
      });
    }
    code.split("\n").forEach((line, index) => {
      for (const rule of RIDE_TOUCHES) {
        if (rule.pattern.test(line)) {
          problems.push(
            `${file}:${index + 1} touches ${rule.what} outside the data layer; go through the data layer (${layer.length} files listed in scripts/checks/dataLayer.mjs)`,
          );
        }
      }
    });
  }
  return problems;
}
