import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseShard, pickShard } from "./shard.mjs";

describe("pickShard", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g"];

  it("returns everything with no shard", () => {
    assert.deepEqual(pickShard(items, undefined), items);
  });

  it("runs every item exactly once across the shards", () => {
    const all = [1, 2, 3, 4].flatMap((i) => pickShard(items, `${i}/4`));
    assert.deepEqual([...all].sort(), items);
  });

  it("rejects bad shards", () => {
    for (const bad of ["", "0/4", "5/4", "x", "1/"])
      assert.throws(() => parseShard(bad));
  });
});
