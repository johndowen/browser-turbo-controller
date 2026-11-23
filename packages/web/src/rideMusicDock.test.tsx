import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DOCK_AVOIDS } from "./musicDockPosition.js";
import { RideMusicDock } from "./RideMusicDock.js";

const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const screen = readFileSync(
  new URL("./RideScreen.tsx", import.meta.url),
  "utf8",
);
const noop = () => undefined;
const song = { title: "A very long song title", artist: "An artist" };
const render = (
  playback: "playing" | "stopped" | null,
  now: { title: string | null; artist: string | null } | null,
  musicOn: boolean,
  startOpen = false,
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
      startOpen={startOpen}
    >
      <p>panel body</p>
    </RideMusicDock>,
  );

describe("Ride music dock", () => {
  it("keeps clear of the workout graph as well as the controls", () => {
    expect(DOCK_AVOIDS).toContain(".wk-graph");
  });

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

  it("keeps the player out of the page flow so the training view is never pushed down", () => {
    const rule = css.match(/\.ride-dock \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("position: fixed");
    for (const [playback, musicOn] of [
      ["playing", true],
      [null, false],
      ["stopped", true],
      [null, true],
    ] as const)
      expect(render(playback, null, musicOn)).toContain("ride-dock");
  });

  it("opens the panel with its controls and a way to close it", () => {
    const html = render("playing", song, true, true);
    expect(html).toContain("panel body");
    expect(html).toContain('aria-label="Music and Coach"');
    expect(html).toContain("Close");
  });

  it("keeps long song titles and artists inside the player and the panel", () => {
    const pill = css.match(/\.ride-dock__song \{[^}]*\}/)?.[0] ?? "";
    for (const text of ["min-width: 0", "text-overflow: ellipsis"])
      expect(pill).toContain(text);
    expect(css).toMatch(
      /\.ride-dock__panel strong,[\s\S]*?text-overflow: ellipsis/,
    );
    expect(css).toMatch(/\.ride-dock__panel \{[^}]*overflow: auto/);
  });

  it("renders the Coach cue line outside the closed panel", () => {
    expect(render("playing", song, true)).not.toContain("ride-coach-line");
    const coachAt = screen.indexOf('className="ride-coach-line"');
    const dockAt = screen.indexOf("<RideMusicDock");
    expect(coachAt).toBeGreaterThan(-1);
    expect(coachAt).toBeLessThan(dockAt);
  });

  it("lifts the player above a bottom-docked control bar", () => {
    expect(render("playing", song, true)).toContain("ride-dock");
    expect(css).toContain("var(--ride-dock-lift, 0px)");
    expect(screen).toContain("barDock={dock}");
  });

  it("offers a handle that moves the player above the Turbo controls", () => {
    expect(render("playing", song, true)).toContain(
      'aria-label="Move music player"',
    );
    const rule = css.match(/\.ride-dock \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toMatch(/z-index: (\d+)/);
    expect(Number(rule.match(/z-index: (\d+)/)?.[1])).toBeGreaterThan(20);
  });
});
