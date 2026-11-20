import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RideMusicDock } from "./RideMusicDock.js";

const noop = () => undefined;
const song = { title: "A very long song title", artist: "An artist" };
const render = (
  playback: "playing" | "stopped" | null,
  now: { title: string | null; artist: string | null } | null,
  musicOn: boolean,
) =>
  renderToStaticMarkup(
    <RideMusicDock
      barDock="top"
      playback={playback}
      now={now}
      musicOn={musicOn}
      onPlay={noop}
      onPause={noop}
      onNextSong={noop}
    >
      <p>panel body</p>
    </RideMusicDock>,
  );

describe("Ride music dock", () => {
  it("shows pause, the song and skip while playing, with the panel closed", () => {
    const html = render("playing", song, true);
    expect(html).toContain('aria-label="Pause music"');
    expect(html).toContain("A very long song title");
    expect(html).toContain('aria-label="Skip song"');
    expect(html).not.toContain("panel body");
  });

  it("offers Play after a stop", () => {
    expect(render("stopped", null, false)).toContain('aria-label="Play music"');
  });

  it("offers a way to start music when music is off", () => {
    expect(render(null, null, false)).toContain("Start music");
  });
});
