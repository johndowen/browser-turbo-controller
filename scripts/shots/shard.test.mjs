import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { parseShard, pickShard } from "./shard.mjs";

const { startState } = await import("./startState.mjs").catch(() => ({}));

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

describe("1358-S2 shots start signed in", () => {
  const dir = path.join(import.meta.dirname, "scenarios");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  it("1358-S2 every scenario but sign-in-screen starts as the fake Rider", () => {
    assert.equal(typeof startState, "function");
    const signedOut = [];
    for (const f of files) {
      const scenario = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const state = startState(scenario);
      if (scenario.signedOut === true) {
        signedOut.push(f);
        assert.equal(state.localStorage["fake-auth"], null);
        continue;
      }
      assert.deepEqual(state.localStorage["fake-auth"], {
        email: "rider@example.com",
      });
      assert.deepEqual(state.api.me, { userId: "fake-user" });
      assert.deepEqual(state.api.fitness, {
        days: scenario.fitnessDays ?? [],
      });
    }
    assert.deepEqual(signedOut, ["sign-in-screen.json"]);
  });
});
