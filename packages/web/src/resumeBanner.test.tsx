import type { InterruptedRide } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MENU_ITEMS } from "./menu.js";
import { ResumeBanner } from "./ResumeBanner.js";

const noop = () => undefined;
const ride = {
  id: "r1",
  lines: [],
  state: { name: "Tempo 40", workoutSeconds: 125, lastTs: 0 },
} as unknown as InterruptedRide;

describe("Resume banner on Workouts", () => {
  it("offers Resume Ride and Discard for the interrupted Ride", () => {
    const html = renderToStaticMarkup(
      <ResumeBanner interrupted={ride} onResume={noop} onDiscard={noop} />,
    );
    expect(html).toContain("Tempo 40");
    expect(html).toContain("Resume Ride");
    expect(html).toContain("Discard");
  });
});

describe("menu without Home", () => {
  it("has no Home item", () => {
    expect(MENU_ITEMS.map((i) => i.screen)).not.toContain("home");
  });
});
