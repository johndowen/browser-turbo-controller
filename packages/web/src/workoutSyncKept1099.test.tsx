import { expect, it } from "vitest";
import { startPlanSync } from "./workoutSync.js";

it("1099-S3 plan sync stays available beside the removed Workout sync", () => {
  expect(typeof startPlanSync).toBe("function");
});
