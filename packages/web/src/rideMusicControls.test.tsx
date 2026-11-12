import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RideMusicControls } from "./RideMusicControls.js";

const noop = () => undefined;
const render = (muted: boolean) =>
  renderToStaticMarkup(
    <RideMusicControls
      volume={0.5}
      muted={muted}
      disabled={false}
      onVolume={noop}
      onMuted={noop}
      onNextSong={noop}
    />,
  );

describe("Ride music controls", () => {
  it("offer volume, mute and Next song", () => {
    const html = render(false);
    expect(html).toContain("Volume");
    expect(html).toContain("Mute");
    expect(html).toContain("Next song");
  });
  it("offer Unmute while muted", () => {
    expect(render(true)).toContain("Unmute");
  });
});
