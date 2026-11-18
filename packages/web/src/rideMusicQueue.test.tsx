import type { SoundtrackQueue } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RideMusicQueue } from "./RideMusicQueue.js";

const song = (n: number) => ({
  trackId: `t${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  tier: "hard" as const,
});
const queue: SoundtrackQueue = {
  now: { ...song(0), secondsLeft: 95 },
  upcoming: [1, 2, 3, 4, 5].map((n) => ({
    ...song(n),
    startsInSeconds: n * 100,
  })),
};

describe("Ride music queue", () => {
  it("shows the song playing now with artist and time left", () => {
    const html = renderToStaticMarkup(<RideMusicQueue queue={queue} />);
    expect(html).toContain("Song 0");
    expect(html).toContain("Artist 0");
    expect(html).toContain("1:35 left");
  });
  it("lists the coming songs with title, artist, intensity and start", () => {
    const html = renderToStaticMarkup(<RideMusicQueue queue={queue} />);
    for (const n of [1, 2, 3, 4, 5]) {
      expect(html).toContain(`Song ${n}`);
      expect(html).toContain(`Artist ${n}`);
    }
    expect(html).toContain("Hard · in 1:40");
  });
  it("names a song without details", () => {
    const html = renderToStaticMarkup(
      <RideMusicQueue
        queue={{
          now: null,
          upcoming: [
            { ...song(1), title: null, artist: null, startsInSeconds: 5 },
          ],
        }}
      />,
    );
    expect(html).toContain("Unknown artist");
  });
});
