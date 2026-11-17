import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const OUT_DIR = "packages/web/public/coach";

export async function generateClips({ lines, outDir, synthesize, existing }) {
  const have = new Set(existing);
  const made = [];
  const missing = [];
  await mkdir(outDir, { recursive: true });
  for (const line of lines) {
    const file = `${line.id}.mp3`;
    if (have.has(file)) continue;
    try {
      const audio = await synthesize(line.text);
      if (!audio || audio.byteLength === 0) throw new Error("empty audio");
      await writeFile(join(outDir, file), audio);
      made.push(line);
    } catch (error) {
      missing.push({ ...line, reason: String(error?.message ?? error) });
    }
  }
  return { made, missing };
}

export async function missingClips({ lines, outDir }) {
  const have = new Set(await readdir(outDir).catch(() => []));
  return lines.filter((l) => !have.has(`${l.id}.mp3`));
}

export function httpSynthesizer({ url, key, voice, fetchImpl = fetch }) {
  return async (text) => {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ input: text, voice, format: "mp3" }),
    });
    if (!response.ok) throw new Error(`provider answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  };
}

export function report({ made, missing }) {
  const lines = [`generated ${made.length} clip(s)`];
  for (const m of missing)
    lines.push(
      `no clip: ${m.id} "${m.text}"${m.reason ? ` (${m.reason})` : ""}`,
    );
  if (missing.length === 0) lines.push("every phrase-bank line has a clip");
  return lines.join("\n");
}

export async function allLines() {
  const core = await import("../../packages/core/src/index.ts");
  const seen = new Map();
  for (const s of core.COACH_STYLES)
    for (const l of core.coachClipLines(s.value)) seen.set(l.id, l);
  return [...seen.values()];
}

async function main() {
  const lines = await allLines();
  if (process.argv.includes("--check")) {
    const missing = await missingClips({ lines, outDir: OUT_DIR });
    console.log(report({ made: [], missing }));
    process.exit(missing.length ? 1 : 0);
  }
  const {
    COACH_TTS_URL: url,
    COACH_TTS_KEY: key,
    COACH_TTS_VOICE,
  } = process.env;
  if (!url || !key) {
    console.error("Set COACH_TTS_URL and COACH_TTS_KEY to generate clips.");
    process.exit(2);
  }
  const outDir = OUT_DIR;
  const result = await generateClips({
    lines,
    outDir,
    synthesize: httpSynthesizer({ url, key, voice: COACH_TTS_VOICE }),
    existing: await readdir(outDir).catch(() => []),
  });
  console.log(report(result));
  process.exit(result.missing.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
