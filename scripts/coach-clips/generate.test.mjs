import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  allLines,
  clipList,
  configureProvider,
  elevenLabsSynthesizer,
  generateClips,
  LIST_FILE,
  report,
  writeClipList,
} from "./generate.mjs";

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

test("ElevenLabs request carries the key header, voice, model and mp3 format", async () => {
  let seen;
  const synthesize = elevenLabsSynthesizer({
    key: "k1",
    voice: "v1",
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return new Response(new Uint8Array([9, 9]));
    },
  });
  const audio = await synthesize("Allez");
  assert.equal(audio.byteLength, 2);
  assert.equal(
    seen.url,
    "https://api.elevenlabs.io/v1/text-to-speech/v1?output_format=mp3_44100_128",
  );
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.headers["xi-api-key"], "k1");
  assert.deepEqual(JSON.parse(seen.init.body), {
    text: "Allez",
    model_id: "eleven_v3",
  });
});

test("ElevenLabs error response is reported as a missing clip", async () => {
  const lines = (await allLines()).slice(0, 1);
  const outDir = await mkdtemp(join(tmpdir(), "clips-"));
  const result = await generateClips({
    lines,
    outDir,
    existing: [],
    synthesize: elevenLabsSynthesizer({
      key: "k",
      voice: "v",
      fetchImpl: async () => new Response("no", { status: 401 }),
    }),
  });
  assert.equal(result.missing.length, 1);
  assert.match(report(result), /no clip: .*provider answered 401/);
  assert.equal((await readdir(outDir)).length, 0);
});

test("empty ElevenLabs audio is treated as a failure", async () => {
  const lines = (await allLines()).slice(0, 1);
  const outDir = await mkdtemp(join(tmpdir(), "clips-"));
  const result = await generateClips({
    lines,
    outDir,
    existing: [],
    synthesize: elevenLabsSynthesizer({
      key: "k",
      voice: "v",
      fetchImpl: async () => new Response(new Uint8Array([])),
    }),
  });
  assert.match(result.missing[0].reason, /empty audio/);
  assert.equal((await readdir(outDir)).length, 0);
});

test("a missing key or voice stops with a message naming what to set", () => {
  const none = configureProvider({});
  assert.match(none.error, /ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID/);
  assert.match(
    configureProvider({ ELEVENLABS_API_KEY: "k" }).error,
    /ELEVENLABS_VOICE_ID/,
  );
  assert.match(
    configureProvider({ COACH_TTS_PROVIDER: "other" }).error,
    /Unknown COACH_TTS_PROVIDER/,
  );
  const ok = configureProvider({
    ELEVENLABS_API_KEY: "k",
    ELEVENLABS_VOICE_ID: "v",
  });
  assert.equal(typeof ok.synthesize, "function");
});

test("the readable clip list matches the lines the generator is given", async () => {
  const lines = (await allLines()).slice(0, 5);
  const outDir = await mkdtemp(join(tmpdir(), "clips-"));
  await writeClipList({ lines, outDir });
  const text = await readFile(join(outDir, LIST_FILE), "utf8");
  assert.equal(text, clipList(lines));
  assert.deepEqual(
    text.trim().split("\n"),
    lines.map((l) => `${l.id}.mp3\t${l.text}`),
  );
});
