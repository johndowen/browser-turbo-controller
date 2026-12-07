import { expect, it } from "vitest";
import { startBlocker } from "./PreRide.js";
import { movePlanTo } from "./planning.js";

it("1096-S5 the Plan and Calendar planning modules still load and a Ride can start", () => {
  expect(typeof movePlanTo).not.toBe("undefined");
  expect(startBlocker(null, true)).toBeNull();
});
