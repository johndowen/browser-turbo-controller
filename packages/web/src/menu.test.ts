// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import { MENU_ITEMS, showsMenu } from "./menu.js";

describe("bottom menu", () => {
  it("offers Workouts, Calendar, Fitness, History and Settings", () => {
    expect(MENU_ITEMS.map((i) => i.label)).toEqual([
      "Workouts",
      "Calendar",
      "Fitness",
      "History",
      "Settings",
    ]);
  });

  it("activates each item to its own screen", () => {
    expect(new Set(MENU_ITEMS.map((i) => i.screen)).size).toBe(
      MENU_ITEMS.length,
    );
  });

  it("shows on every screen except the Ride screen", () => {
    expect(showsMenu({ riding: false, settingUp: false })).toBe(true);
    expect(showsMenu({ riding: true, settingUp: false })).toBe(false);
  });
});
