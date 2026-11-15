import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RemoteMusic } from "./RemoteMusic.js";

const noop = () => undefined;
const render = (
  music: { volume: number; muted: boolean } | null,
  disabled = false,
) =>
  renderToStaticMarkup(
    <RemoteMusic
      music={music}
      disabled={disabled}
      onVolume={noop}
      onMuted={noop}
      onNextSong={noop}
    />,
  );

describe("the Remote's music controls", () => {
  it("are hidden, not disabled, without a Soundtrack", () => {
    expect(render(null)).toBe("");
  });
  it("offer Volume, Mute and Next song", () => {
    const html = render({ volume: 0.5, muted: false });
    expect(html).toContain("Volume");
    expect(html).toContain('value="50"');
    expect(html).toContain("Mute");
    expect(html).toContain("Next song");
  });
  it("offer Unmute while muted", () => {
    expect(render({ volume: 0.5, muted: true })).toContain("Unmute");
  });
  it("are disabled while reconnecting", () => {
    expect(render({ volume: 0.5, muted: false }, true)).toContain("disabled");
  });
});
