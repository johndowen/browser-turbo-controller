import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const TRACKS_FILE = "packages/core/src/suggestedTracks.ts";
const STOREFRONT = "gb";

export function normalize(text) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]/g, "")
    .replace(/\s+-\s+.*$/, "")
    .replace(/\b(feat|ft|featuring)\b.*$/, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function readSuggested(source) {
  const tracks = [];
  let genre = "";
  let tier = "";
  let current = {};
  for (const line of source.replace(/:\n\s+"/g, ': "').split("\n")) {
    const g = /^ {2}"?([a-z-]+)"?: \{$/.exec(line);
    if (g?.[1]) genre = g[1];
    const t = /^ {4}"?([a-z-]+)"?: \[$/.exec(line);
    if (t?.[1]) tier = t[1];
    for (const field of line.matchAll(
      /\b(title|artist|spotifyId|appleMusicId): "((?:[^"\\]|\\.)*)"/g,
    ))
      if (field[1]) current[field[1]] = JSON.parse(`"${field[2]}"`);
    if (/\}\s*,?$/.test(line) && current.spotifyId) {
      tracks.push({ genre, tier, ...current });
      current = {};
    }
  }
  return tracks;
}

export function pickMatch(track, results) {
  const title = normalize(track.title);
  const artist = normalize(track.artist);
  const sameArtist = (r) => {
    const a = normalize(r.artistName);
    return a === artist || a.includes(artist) || artist.includes(a);
  };
  const exact = results.find(
    (r) => sameArtist(r) && normalize(r.name) === title,
  );
  if (exact) return { kind: "match", id: exact.id };
  const close = results.find(
    (r) =>
      sameArtist(r) &&
      (normalize(r.name).startsWith(title) ||
        title.startsWith(normalize(r.name))),
  );
  if (close)
    return {
      kind: "doubtful",
      id: close.id,
      found: `${close.name} by ${close.artistName}`,
    };
  return { kind: "missing" };
}

export function writeIds(source, ids) {
  const inline = source.replace(
    /spotifyId: "([^"]+)"(?:, appleMusicId: "[^"]*")? \}/g,
    (whole, spotifyId) => {
      const id = ids.get(spotifyId);
      return id ? `spotifyId: "${spotifyId}", appleMusicId: "${id}" }` : whole;
    },
  );
  return inline.replace(
    /^(\s+)spotifyId: "([^"]+)",\n(?:\s+appleMusicId: "[^"]*",\n)?/gm,
    (whole, indent, spotifyId) => {
      const id = ids.get(spotifyId);
      return id
        ? `${indent}spotifyId: "${spotifyId}",\n${indent}appleMusicId: "${id}",\n`
        : whole;
    },
  );
}

const asResults = (body) => {
  const rows = body?.results?.songs?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => ({
      id: row?.id,
      name: row?.attributes?.name,
      artistName: row?.attributes?.artistName,
    }))
    .filter(
      (r) =>
        typeof r.id === "string" &&
        typeof r.name === "string" &&
        typeof r.artistName === "string",
    );
};

export async function search(track, token, fetcher = fetch) {
  const term = `${track.title} ${track.artist}`;
  const url = `https://api.music.apple.com/v1/catalog/${STOREFRONT}/search?types=songs&limit=10&term=${encodeURIComponent(term)}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetcher(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (res.status === 401 || res.status === 403)
      throw new Error(
        "Apple Music refused the developer token. Sign a new one with scripts/apple-music-token.mjs.",
      );
    if (!res.ok) throw new Error(`Apple Music search failed (${res.status}).`);
    return asResults(await res.json());
  }
  throw new Error("Apple Music kept asking to slow down. Try again later.");
}

export function report(outcomes) {
  const byTier = new Map();
  for (const o of outcomes) {
    const key = `${o.track.genre} · ${o.track.tier}`;
    const row = byTier.get(key) ?? { total: 0, matched: 0, problems: [] };
    row.total++;
    if (o.result.kind === "match") row.matched++;
    else
      row.problems.push(
        o.result.kind === "doubtful"
          ? `- doubtful: ${o.track.title} by ${o.track.artist} → found "${o.result.found}" (not used; confirm on #316)`
          : `- not found: ${o.track.title} by ${o.track.artist}`,
      );
    byTier.set(key, row);
  }
  const short = [...byTier]
    .filter(([, r]) => r.matched < r.total / 2)
    .map(([key, r]) => `- ${key}: ${r.matched} of ${r.total} matched`);
  const lines = [];
  if (short.length) lines.push("**Short of tracks:**", ...short, "");
  for (const [key, r] of byTier)
    if (r.problems.length)
      lines.push(
        `**${key}** (${r.matched} of ${r.total} matched)`,
        ...r.problems,
        "",
      );
  const matched = outcomes.filter((o) => o.result.kind === "match").length;
  lines.unshift(
    `Matched ${matched} of ${outcomes.length} suggested tracks in the UK Apple Music catalog.`,
    "",
  );
  return lines.join("\n");
}

async function main() {
  const token = process.env.VITE_APPLE_MUSIC_TOKEN;
  if (!token) {
    console.error(
      "Set VITE_APPLE_MUSIC_TOKEN (from scripts/apple-music-token.mjs) first.",
    );
    process.exitCode = 1;
    return;
  }
  const source = readFileSync(TRACKS_FILE, "utf8");
  const outcomes = [];
  for (const track of readSuggested(source)) {
    const result = pickMatch(track, await search(track, token));
    outcomes.push({ track, result });
    process.stderr.write(result.kind === "match" ? "." : "?");
  }
  process.stderr.write("\n");
  const ids = new Map(
    outcomes
      .filter((o) => o.result.kind === "match")
      .map((o) => [o.track.spotifyId, o.result.id]),
  );
  writeFileSync(TRACKS_FILE, writeIds(source, ids));
  spawnSync("pnpm", ["exec", "biome", "format", "--write", TRACKS_FILE], {
    stdio: "ignore",
  });
  console.log(report(outcomes));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
}
