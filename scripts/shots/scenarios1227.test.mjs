import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const dir = new URL("./scenarios/", import.meta.url);
const four = [
  "settings.json",
  "settings-music-sources.json",
  "settings-remove-playlists.json",
  "settings-spotify-playlists.json",
];
const clicks = (file) =>
  [
    ...readFileSync(new URL(file, dir), "utf8").matchAll(
      /"css":\s*"((?:[^"\\]|\\.)*)"/g,
    ),
  ].map((m) => m[1]);

describe("1227", () => {
  it("1227-S1 no scenario opens a Settings section by position", () => {
    const bad = four.filter((f) =>
      clicks(f).some((c) => /\.section:nth-(of-type|child)\(/.test(c)),
    );
    assert.deepEqual(bad, []);
  });
  it("1227-S2 the four scenarios open Connections by its heading", () => {
    for (const f of four)
      assert.ok(
        clicks(f).includes("summary:has(h3:text-is('Connections'))"),
        `${f} does not open Connections by heading`,
      );
  });
});
