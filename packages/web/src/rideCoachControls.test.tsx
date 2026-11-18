import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RideCoachControls } from "./RideCoachControls.js";

const noop = () => undefined;
const render = (on: boolean, blocked: boolean) =>
  renderToStaticMarkup(
    <RideCoachControls
      on={on}
      volume={0.5}
      coachStyle="encouraging"
      blocked={blocked}
      onToggle={noop}
      onVolume={noop}
      onStyle={noop}
    />,
  );

describe("Ride Coach controls", () => {
  it("shows the Coach off with a volume", () => {
    const html = render(false, false);
    expect(html).toContain("Coach off");
    expect(html).toContain("Coach volume");
  });
  it("says so when the browser will not allow speech", () => {
    expect(render(true, true)).toContain(
      "This browser will not let the Coach speak.",
    );
  });
  it("stays quiet about speech while the Coach is off", () => {
    expect(render(false, true)).not.toContain("will not let");
  });
  it("offers every Coach style with the current one pressed", () => {
    const html = render(false, false);
    expect(html).toContain("Coach style");
    expect(html).toContain("Aggressive");
    expect(html).not.toContain("Calm");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Encouraging/);
  });
});
