import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (...p: string[]) => readFileSync(join(__dirname, ...p), "utf8");

it("1123-S1 a deleted Ride is deleted in the account only: no device-side deleted-Ride list exists", () => {
  expect(existsSync(join(__dirname, "deletedRides.ts"))).toBe(false);
  for (const f of ["App.tsx", "SettingsScreen.tsx", "ridesSync.ts"])
    expect(read(f)).not.toMatch(/turbo\.deletedRides|deletedRides\.js/);
  expect(read("..", "..", "..", "docs", "storage.md")).not.toMatch(
    /turbo\.deletedRides/,
  );
});
