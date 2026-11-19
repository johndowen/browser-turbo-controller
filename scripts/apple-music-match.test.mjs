import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  normalize,
  pickMatch,
  readSuggested,
  report,
  search,
  TRACKS_FILE,
  writeIds,
} from "./apple-music-match.mjs";

const SOURCE = `export const SUGGESTED_TRACKS = {
  rock: {
    easy: [
      {
        title: "Free Fallin'",
        artist: "Tom Petty",
        spotifyId: "s1",
      },
    ],
  },
  "hip-hop": {
    "all-out": [
      {
        title: "Lose Yourself",
        artist: "Eminem",
        spotifyId: "s2",
        appleMusicId: "old",
      },
    ],
  },
};
`;

describe("matching suggested tracks to Apple Music", () => {
  it("reads every shipped suggested track with its Genre and Energy Tier", () => {
    const tracks = readSuggested(readFileSync(TRACKS_FILE, "utf8"));
    assert.ok(tracks.length >= 473);
    assert.ok(tracks.every((t) => t.title && t.artist && t.spotifyId));
    assert.deepEqual(
      [...new Set(tracks.map((t) => `${t.genre}/${t.tier}`))].length,
      28,
    );
  });

  it("reads a title the formatter wrapped onto its own line", () => {
    const wrapped = `export const SUGGESTED_TRACKS = {
  latin: {
    hard: [
      {
        title:
          "A very long title",
        artist: "Someone",
        spotifyId: "s9",
      },
    ],
  },
};
`;
    assert.deepEqual(readSuggested(wrapped), [
      {
        genre: "latin",
        tier: "hard",
        title: "A very long title",
        artist: "Someone",
        spotifyId: "s9",
      },
    ]);
  });

  it("reads quoted keys and existing Apple Music IDs", () => {
    assert.deepEqual(readSuggested(SOURCE), [
      {
        genre: "rock",
        tier: "easy",
        title: "Free Fallin'",
        artist: "Tom Petty",
        spotifyId: "s1",
      },
      {
        genre: "hip-hop",
        tier: "all-out",
        title: "Lose Yourself",
        artist: "Eminem",
        spotifyId: "s2",
        appleMusicId: "old",
      },
    ]);
  });

  it("ignores case, accents, punctuation, versions and featured artists", () => {
    assert.equal(normalize("Beyoncé"), "beyonce");
    assert.equal(normalize('Lose Yourself - From "8 Mile"'), "lose yourself");
    assert.equal(normalize("Stay (feat. Justin Bieber)"), "stay");
    assert.equal(normalize("Mr. Brightside [Remastered]"), "mr brightside");
    assert.equal(normalize("Simon & Garfunkel"), "simon and garfunkel");
  });

  it("takes an exact title by the same artist, flags a near one, and misses the rest", () => {
    const track = { title: "Free Fallin'", artist: "Tom Petty" };
    assert.deepEqual(
      pickMatch(track, [
        { id: "x", name: "Free Fallin'", artistName: "John Mayer" },
        {
          id: "y",
          name: "Free Fallin' (2020 Remaster)",
          artistName: "Tom Petty",
        },
      ]),
      { kind: "match", id: "y" },
    );
    assert.deepEqual(
      pickMatch(track, [
        {
          id: "z",
          name: "Free Fallin' Live at the Fillmore",
          artistName: "Tom Petty",
        },
      ]),
      {
        kind: "doubtful",
        id: "z",
        found: "Free Fallin' Live at the Fillmore by Tom Petty",
      },
    );
    assert.deepEqual(
      pickMatch(track, [{ id: "q", name: "Other", artistName: "Tom Petty" }]),
      { kind: "missing" },
    );
  });

  it("writes IDs after each Spotify ID, replacing an old one and leaving others alone", () => {
    const out = writeIds(
      SOURCE,
      new Map([
        ["s1", "111"],
        ["s2", "222"],
      ]),
    );
    assert.match(out, /spotifyId: "s1",\n {8}appleMusicId: "111",\n/);
    assert.match(out, /spotifyId: "s2",\n {8}appleMusicId: "222",\n/);
    assert.doesNotMatch(out, /"old"/);
    assert.equal(writeIds(SOURCE, new Map()), SOURCE);
  });

  it("searches the UK catalog with the token and retries when asked to slow down", async () => {
    const calls = [];
    const replies = [
      { status: 429, ok: false },
      {
        status: 200,
        ok: true,
        json: async () => ({
          results: {
            songs: {
              data: [
                { id: "1", attributes: { name: "A", artistName: "B" } },
                { id: 2, attributes: {} },
              ],
            },
          },
        }),
      },
    ];
    const fetcher = async (url, init) => {
      calls.push({ url, auth: init.headers.Authorization });
      return replies.shift();
    };
    const results = await search({ title: "A", artist: "B" }, "tok", fetcher);
    assert.deepEqual(results, [{ id: "1", name: "A", artistName: "B" }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /\/v1\/catalog\/gb\/search\?types=songs/);
    assert.equal(calls[0].auth, "Bearer tok");
    await assert.rejects(
      search({ title: "A", artist: "B" }, "tok", async () => ({
        status: 401,
        ok: false,
      })),
      /refused the developer token/,
    );
  });

  it("reports totals, tiers short of tracks, and each miss for review", () => {
    const outcomes = [
      {
        track: { genre: "rock", tier: "easy", title: "A", artist: "X" },
        result: { kind: "match", id: "1" },
      },
      {
        track: { genre: "pop", tier: "hard", title: "B", artist: "Y" },
        result: { kind: "missing" },
      },
      {
        track: { genre: "pop", tier: "hard", title: "C", artist: "Z" },
        result: { kind: "doubtful", id: "3", found: "C Live by Z" },
      },
    ];
    const text = report(outcomes);
    assert.match(text, /^Matched 1 of 3 suggested tracks/);
    assert.match(text, /Short of tracks:\*\*\n- pop · hard: 0 of 2 matched/);
    assert.match(text, /- not found: B by Y/);
    assert.match(
      text,
      /- doubtful: C by Z → found "C Live by Z" \(not used; confirm on #316\)/,
    );
  });
});

describe("one-line suggested tracks", () => {
  const ONE_LINE = `  rock: {
    easy: [
      { title: "Song 2", artist: "Blur", spotifyId: "s3" },
      { title: "Say \\"Hi\\"", artist: "X", spotifyId: "s4", appleMusicId: "old" },
    ],
  },
`;

  it("reads them, escaped quotes included", () => {
    assert.deepEqual(readSuggested(ONE_LINE), [
      {
        genre: "rock",
        tier: "easy",
        title: "Song 2",
        artist: "Blur",
        spotifyId: "s3",
      },
      {
        genre: "rock",
        tier: "easy",
        title: 'Say "Hi"',
        artist: "X",
        spotifyId: "s4",
        appleMusicId: "old",
      },
    ]);
  });

  it("writes their IDs in place", () => {
    const out = writeIds(
      ONE_LINE,
      new Map([
        ["s3", "333"],
        ["s4", "444"],
      ]),
    );
    assert.match(out, /spotifyId: "s3", appleMusicId: "333" \}/);
    assert.match(out, /spotifyId: "s4", appleMusicId: "444" \}/);
  });
});
