import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { coachKey } from "./coachSettings.js";
import { RemoteCoach } from "./RemoteCoach.js";
import { RideCoachControls } from "./RideCoachControls.js";

const noop = () => undefined;
const base = { on: true, volume: 0.5, style: "encouraging" } as const;

describe("Coach keyboard shortcuts", () => {
  it("C toggles the Coach", () => {
    expect(coachKey(base, "c")?.on).toBe(false);
    expect(coachKey({ ...base, on: false }, "C")?.on).toBe(true);
  });
  it("plus and minus change the volume within 0 to 1", () => {
    expect(coachKey(base, "+")?.volume).toBeCloseTo(0.55);
    expect(coachKey(base, "-")?.volume).toBeCloseTo(0.45);
    expect(coachKey({ ...base, volume: 1 }, "+")?.volume).toBe(1);
    expect(coachKey({ ...base, volume: 0 }, "-")?.volume).toBe(0);
  });
  it("ignores other keys", () => {
    expect(coachKey(base, "x")).toBeNull();
  });
});

describe("Coach line on screen", () => {
  const render = (line: string | null) =>
    renderToStaticMarkup(
      <RideCoachControls
        on
        volume={0.5}
        coachStyle="encouraging"
        blocked={false}
        line={line}
        onToggle={noop}
        onVolume={noop}
        onStyle={noop}
      />,
    );
  it("shows the last spoken cue as a line", () => {
    expect(render("One minute to go. Dig deep, you can do this.")).toContain(
      "One minute to go. Dig deep, you can do this.",
    );
  });
  it("offers the Encouraging and Aggressive tones and no Calm", () => {
    const html = render(null);
    expect(html).toContain("Encouraging");
    expect(html).toContain("Aggressive");
    expect(html).not.toMatch(/calm/i);
  });
  it("shows no line before the first cue", () => {
    expect(render(null)).not.toContain("ride-coach-line");
  });
});

describe("the Remote's Coach controls", () => {
  const render = (coach: { on: boolean; volume: number } | null, d = false) =>
    renderToStaticMarkup(
      <RemoteCoach
        coach={coach}
        disabled={d}
        onToggle={noop}
        onVolume={noop}
      />,
    );
  it("are hidden without Coach support", () => {
    expect(render(null)).toBe("");
  });
  it("offer a toggle and a volume", () => {
    const html = render({ on: false, volume: 0.5 });
    expect(html).toContain("Coach off");
    expect(html).toContain('value="50"');
  });
  it("are disabled while reconnecting", () => {
    expect(render({ on: true, volume: 1 }, true)).toContain("disabled");
  });
});
