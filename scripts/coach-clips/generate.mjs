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

export const ELEVENLABS = {
  url: "https://api.elevenlabs.io/v1/text-to-speech",
  model: "eleven_v3",
  outputFormat: "mp3_44100_128",
};

export const LIST_FILE = "clips.txt";

export function elevenLabsSynthesizer({
  key,
  voice,
  model = ELEVENLABS.model,
  outputFormat = ELEVENLABS.outputFormat,
  baseUrl = ELEVENLABS.url,
  fetchImpl = fetch,
}) {
  return async (text) => {
    const url = `${baseUrl}/${encodeURIComponent(voice)}?output_format=${encodeURIComponent(outputFormat)}`;
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "xi-api-key": key,
        "content-type": "application/json",
        accept: "audio/mpeg",
      },
      body: JSON.stringify({ text, model_id: model }),
    });
    if (!response.ok) throw new Error(`provider answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  };
}

export const PROVIDERS = {
  elevenlabs: {
    required: [
      ["ELEVENLABS_API_KEY", "key"],
      ["ELEVENLABS_VOICE_ID", "voice"],
    ],
    create: (settings, env) =>
      elevenLabsSynthesizer({
        ...settings,
        model: env.ELEVENLABS_MODEL || ELEVENLABS.model,
        outputFormat: env.ELEVENLABS_OUTPUT_FORMAT || ELEVENLABS.outputFormat,
      }),
  },
};

export function configureProvider(env) {
  const name = env.COACH_TTS_PROVIDER || "elevenlabs";
  const provider = PROVIDERS[name];
  if (!provider)
    return {
      error: `Unknown COACH_TTS_PROVIDER "${name}". Use one of: ${Object.keys(PROVIDERS).join(", ")}.`,
    };
  const settings = {};
  const unset = [];
  for (const [variable, field] of provider.required) {
    if (env[variable]) settings[field] = env[variable];
    else unset.push(variable);
  }
  if (unset.length)
    return { error: `Set ${unset.join(" and ")} to generate clips.` };
  return { synthesize: provider.create(settings, env) };
}

export function clipList(lines) {
  return `${lines.map((l) => `${l.id}.mp3\t${l.text}`).join("\n")}\n`;
}

export async function writeClipList({ lines, outDir }) {
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, LIST_FILE), clipList(lines));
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

const HELP = `Generate the Coach's pre-recorded clips with ElevenLabs.

  ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... node scripts/coach-clips/generate.mjs

Optional: ELEVENLABS_MODEL (default ${ELEVENLABS.model}), ELEVENLABS_OUTPUT_FORMAT (default ${ELEVENLABS.outputFormat}), COACH_TTS_PROVIDER (default elevenlabs).
Clips that already exist are skipped. --only <clip id> remakes one clip. --check lists lines with no clip.
Writes ${LIST_FILE} beside the clips: each file name and the line it speaks.`;

async function main() {
  if (process.argv.includes("--help")) {
    console.log(HELP);
    return;
  }
  const lines = await allLines();
  if (process.argv.includes("--check")) {
    const missing = await missingClips({ lines, outDir: OUT_DIR });
    console.log(report({ made: [], missing }));
    process.exit(missing.length ? 1 : 0);
  }
  const onlyAt = process.argv.indexOf("--only");
  const only = onlyAt > -1 ? process.argv[onlyAt + 1] : undefined;
  const chosen = only ? lines.filter((l) => l.id === only) : lines;
  if (only && chosen.length === 0) {
    console.error(`No phrase-bank line has the clip id "${only}".`);
    process.exit(2);
  }
  const { error, synthesize } = configureProvider(process.env);
  if (error) {
    console.error(error);
    process.exit(2);
  }
  await writeClipList({ lines, outDir: OUT_DIR });
  const result = await generateClips({
    lines: chosen,
    outDir: OUT_DIR,
    synthesize,
    existing: only ? [] : await readdir(OUT_DIR).catch(() => []),
  });
  console.log(report(result));
  process.exit(result.missing.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
