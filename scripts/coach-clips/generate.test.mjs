import assert from "node:assert/strict";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { allLines, generateClips, report } from "./generate.mjs";

test("generation script covers every phrase-bank line and reports any line with no clip", async () => {
  const lines = await allLines();
  assert.ok(lines.length > 30);
  const outDir = await mkdtemp(join(tmpdir(), "clips-"));
  const failing = lines[3].text;
  const result = await generateClips({
    lines,
    outDir,
    existing: [],
    synthesize: async (text) => {
      if (text === failing) throw new Error("provider down");
      return new Uint8Array([1, 2, 3]);
    },
  });
  assert.equal((await readdir(outDir)).length, lines.length - 1);
  assert.deepEqual(
    result.missing.map((m) => m.text),
    [failing],
  );
  assert.match(report(result), /no clip: .*provider down/);
});

test("generation skips clips that already exist", async () => {
  const lines = (await allLines()).slice(0, 3);
  const outDir = await mkdtemp(join(tmpdir(), "clips-"));
  let calls = 0;
  await generateClips({
    lines,
    outDir,
    existing: [`${lines[0].id}.mp3`],
    synthesize: async () => {
      calls++;
      return new Uint8Array([1]);
    },
  });
  assert.equal(calls, 2);
});
