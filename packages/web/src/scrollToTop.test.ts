import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { scrollToTop } from "./scrollToTop.js";

const source = (name: string) =>
  readFileSync(new URL(name, import.meta.url), "utf8");

describe("scroll reset", () => {
  it("scrolls the page to the top-left", () => {
    const scrollTo = vi.fn();
    scrollToTop({ scrollTo });
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("runs when the screen, the Ride, setup or the pre-ride to Ride step changes", () => {
    expect(source("./App.tsx")).toMatch(
      /useScrollToTop\([^)]*screen[^)]*riding[^)]*rerunSetup/s,
    );
    expect(source("./RideScreen.tsx")).toMatch(/useScrollToTop\(/);
  });
});
