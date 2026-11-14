import { describe, expect, it } from "vitest";
import { ITEM_FIELDS, parsePlaylistItem } from "./playlistItems";

describe("parsePlaylistItem", () => {
  it("reads id and length from the current item shape", () => {
    expect(
      parsePlaylistItem({ item: { id: "t1", duration_ms: 200000 } }),
    ).toEqual({ id: "t1", durationMs: 200000 });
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
