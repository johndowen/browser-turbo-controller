import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { footprintProblems, repoFootprint } from "./footprint.mjs";

const MANIFEST = "scripts/factory/manifest.json";
const SETTINGS = "factory.settings.json";

export function assertNeutralFile(metaUrl) {
  const path = fileURLToPath(metaUrl);
  const manifest = existsSync(MANIFEST)
    ? JSON.parse(readFileSync(MANIFEST, "utf8")).files
    : {};
  const settings = existsSync(SETTINGS)
    ? JSON.parse(readFileSync(SETTINGS, "utf8"))
    : {};
  assert.deepEqual(
    footprintProblems(
      [[path, readFileSync(path, "utf8")]],
      repoFootprint({ manifest, settings }),
    ),
    [],
  );
}
