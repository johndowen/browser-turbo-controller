import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RideMusicControls } from "./RideMusicControls.js";

const noop = () => undefined;
const render = (
  muted: boolean,
  playback: "playing" | "stopped" = "playing",
  playOnly = false,
) =>
  renderToStaticMarkup(
    <RideMusicControls
      volume={0.5}
      muted={muted}
      disabled={false}
      onVolume={noop}
      onMuted={noop}
      onNextSong={noop}
      playback={playback}
      playOnly={playOnly}
      onPlay={noop}
      onPause={noop}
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
  it("show Pause while music plays and Play when it has stopped", () => {
    expect(render(false, "playing")).toContain("Pause");
    expect(render(false, "playing")).not.toContain("Play<");
    expect(render(false, "stopped")).toContain("Play");
    expect(render(false, "stopped")).not.toContain("Pause");
  });
  it("offer only Play after a music error", () => {
    const html = render(false, "stopped", true);
    expect(html).toContain("Play");
    expect(html).not.toContain("Next song");
  });
  it("shows a Pause control in the same placement as Play while music plays", () => {
    const label = (html: string) =>
      html
        .slice(html.indexOf("<button"))
        .match(/<button[\s\S]*?<\/button>/)?.[0]
        .replace(/<[^>]*>/g, "")
        .trim();
    expect(label(render(false, "playing"))).toBe("Pause");
    expect(label(render(false, "stopped"))).toBe("Play");
  });
});
