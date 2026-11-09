// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import { MENU_ITEMS, showsMenu } from "./menu.js";
import { type Box, pickNext } from "./spatialFocus.js";

// The menu is a row of native buttons: Enter/Space click the focused one, and the
// Remote's select clicks it too; left/right move focus by position (spatialFocus).
const row: Box[] = MENU_ITEMS.map((_, i) => ({
  left: i * 100,
  top: 0,
  width: 100,
  height: 40,
}));

describe("bottom menu", () => {
  it("offers Workouts, Calendar, Fitness, History, Devices and Settings", () => {
    expect(MENU_ITEMS.map((i) => i.label)).toEqual([
      "Workouts",
      "Calendar",
      "Fitness",
      "History",
      "Devices",
      "Settings",
    ]);
  });

  it("reaches every item from the first with Remote right, and back again with left", () => {
    let at = 0;
    const visited = [at];
    for (;;) {
      const next = pickNext(row[at]!, row, "right");
      if (next === null) break;
      at = next;
      visited.push(at);
    }
    expect(visited).toEqual(MENU_ITEMS.map((_, i) => i));
    for (let i = MENU_ITEMS.length - 1; i > 0; i--)
      expect(pickNext(row[i]!, row, "left")).toBe(i - 1);
  });

  it("activates each item to its own screen", () => {
    expect(new Set(MENU_ITEMS.map((i) => i.screen)).size).toBe(
      MENU_ITEMS.length,
    );
  });

  it("shows on every screen except the Ride screen", () => {
    expect(showsMenu({ riding: false, settingUp: false })).toBe(true);
    expect(showsMenu({ riding: true, settingUp: false })).toBe(false);
    expect(showsMenu({ riding: false, settingUp: true })).toBe(false);
  });
});
