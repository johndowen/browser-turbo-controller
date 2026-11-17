import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ControlBar, type ControlBarProps } from "./ControlBar.js";

const BAR: ControlBarProps = {
  dock: "bottom",
  onDock: () => undefined,
  paused: false,
  over: false,
  intensity: 100,
  lowerDisabled: false,
  raiseDisabled: false,
  onToggle: () => undefined,
  onLower: () => undefined,
  onRaise: () => undefined,
  onSkip: () => undefined,
  onLap: () => undefined,
  onFinish: () => undefined,
  onDiscard: () => undefined,
};

describe("the Ride screen's adjustment control", () => {
  it("shows percent during a power Step", () => {
    const html = renderToStaticMarkup(<ControlBar {...BAR} intensity={105} />);
    expect(html).toContain("105%");
    expect(html).toContain("+1%");
    expect(html).not.toContain("bpm");
  });

  it("shows bpm during a Heart-rate Step", () => {
    const html = renderToStaticMarkup(<ControlBar {...BAR} targetBpm={145} />);
    expect(html).toContain("145 bpm");
    expect(html).toContain("+1 bpm");
    expect(html).toContain("−1 bpm");
    expect(html).not.toContain("+1%");
  });

  it("disables the button at the limit", () => {
    const html = renderToStaticMarkup(
      <ControlBar {...BAR} targetBpm={160} raiseDisabled />,
    );
    expect(html).toMatch(/disabled=""[^>]*>\+1 bpm/);
  });
});
