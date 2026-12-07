import { STARTER_WORKOUTS } from "@turbo/core";
import { expect, it } from "vitest";
import { startBlocker } from "./PreRide.js";

it("1095-S5 Starter Workouts stay inside the app and a simulated start is not blocked", () => {
  expect(STARTER_WORKOUTS.length).toBeGreaterThan(0);
  expect(startBlocker(null, true)).toBeNull();
});

it("1115-S5 Starter Workouts stay inside the app and a simulated start is not blocked", () => {
  expect(STARTER_WORKOUTS.length).toBeGreaterThan(0);
  expect(startBlocker(null, true)).toBeNull();
});
