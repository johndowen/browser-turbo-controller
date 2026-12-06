import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

it("980-S1 the old Ride sync, the deleted-Ride lists and /api/rides no longer exist", () => {
  expect(existsSync(join(root, "api/rides.ts"))).toBe(false);
  expect(existsSync(join(root, "packages/core/src/rideServerAdapter.ts"))).toBe(
    false,
  );
  expect(existsSync(join(root, "packages/web/src/deletedRides.ts"))).toBe(
    false,
  );
  expect(read("api/_lib/rides.ts")).not.toMatch(/handleRides/);
  expect(read("packages/core/src/rideSync.ts")).not.toMatch(/class RideSync/);
  expect(read("packages/web/src/App.tsx")).not.toMatch(/deletedRides/);
  expect(read("packages/web/src/SettingsScreen.tsx")).not.toMatch(
    /deletedRides/,
  );
});
