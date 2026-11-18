import { describe, expect, it } from "vitest";
import { ITEM_FIELDS, parsePlaylistItem } from "./playlistItems";

describe("parsePlaylistItem", () => {
  it("reads id and length from the current item shape", () => {
    expect(
      parsePlaylistItem({ item: { id: "t1", duration_ms: 200000 } }),
    ).toEqual({
      id: "t1",
      durationMs: 200000,
      title: undefined,
      artist: undefined,
    });
  });
  it("reads the title and first artist", () => {
    expect(
      parsePlaylistItem({
        item: {
          id: "t1",
          name: "Dreams",
          duration_ms: 1,
          artists: [{ name: "Fleetwood Mac" }, { name: "Other" }],
        },
      }),
    ).toMatchObject({ title: "Dreams", artist: "Fleetwood Mac" });
  });
  it("skips empty entries and the old track shape", () => {
    expect(parsePlaylistItem({})).toBeNull();
    expect(parsePlaylistItem({ track: { id: "t1" } })).toBeNull();
  });
  it("asks Spotify for the item field", () => {
    expect(ITEM_FIELDS).toContain("item(");
    expect(ITEM_FIELDS).not.toContain("track(");
  });
});
