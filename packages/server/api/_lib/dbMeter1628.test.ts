import assert from "node:assert/strict";
import { test } from "node:test";

const mod = await import("./dbMeter.js").catch(() => undefined);

test("1628-S1 meteredSql counts the JSON bytes of every row of every call", async () => {
  assert.ok(mod);
  const meter = mod.readMeter();
  const rows = [{ a: "xyz" }, { b: 2 }];
  const s = mod.meteredSql(async () => rows, meter);
  assert.deepEqual(await s`select 1`, rows);
  assert.deepEqual(await s`select 2`, rows);
  assert.equal(meter.bytes, 36);
});

test("1628-S2 meteredBuild counts the rows of query", async () => {
  assert.ok(mod);
  const meter = mod.readMeter();
  const build = (_url: string) => ({
    query: async (_t: string, _p?: unknown[]) => [{ k: 1 }],
  });
  const out = await mod
    .meteredBuild(
      build,
      meter,
    )("postgres://none")
    .query("select 1", []);
  assert.deepEqual(out, [{ k: 1 }]);
  assert.equal(meter.bytes, 7);
});

test("1628-S3 an empty answer counts 0 bytes", async () => {
  assert.ok(mod);
  const meter = mod.readMeter();
  await mod.meteredSql(async () => [], meter)`select 1`;
  assert.equal(meter.bytes, 0);
});
