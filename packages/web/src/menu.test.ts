// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import { MENU_ITEMS, showsMenu, sidebarDisabled } from "./menu.js";

describe("bottom menu", () => {
  it("offers Calendar, Workouts, Fitness, Devices and Settings", () => {
    expect(MENU_ITEMS.map((i) => i.label)).toEqual([
      "Calendar",
      "Workouts",
      "Fitness",
      "Devices",
      "Settings",
    ]);
  });

  it("activates each item to its own screen", () => {
    expect(new Set(MENU_ITEMS.map((i) => i.screen)).size).toBe(
      MENU_ITEMS.length,
    );
  });

  it("shows on every screen except the Ride screen", () => {
    expect(showsMenu({ riding: false })).toBe(true);
    expect(showsMenu({ riding: true })).toBe(false);
  });

  it("keeps the sidebar on Ride with every entry disabled", () => {
    expect(sidebarDisabled({ riding: true })).toBe(true);
    expect(sidebarDisabled({ riding: false })).toBe(false);
  });
});

describe("desktop sidebar", () => {
  it("has no History item (Calendar's List view covers it)", async () => {
    const { SIDEBAR_ITEMS } = await import("./menu.js");
    expect(SIDEBAR_ITEMS.map((i) => i.label)).toEqual([
      "Calendar",
      "Workouts",
      "Fitness",
      "Devices",
      "Settings",
    ]);
  });
});
