import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { lookupTrack } from "../scripts/spotify-lookup.mjs";
import { sandboxEnv } from "./sandbox.ts";
import { spotifyEnv } from "./spotifyEnv.ts";

const CANARY_ID = "canary-id-7f3a91c2";
const CANARY_SECRET = "canary-secret-b81d40e6";
const credentials = {
  SPOTIFY_LOOKUP_CLIENT_ID: CANARY_ID,
  SPOTIFY_LOOKUP_CLIENT_SECRET: CANARY_SECRET,
};
const SKIPPED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "shots",
]);
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`.replace(/^\.\//, "");
    if (!entry.isDirectory()) return [path];
    return SKIPPED_DIRS.has(entry.name) ? [] : walk(path);
  });
const trackedFiles = (): string[] => {
  try {
    return execFileSync("git", ["ls-files"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).split("\n");
  } catch {
    return walk(".");
  }
};
const both = (key: string): string | undefined =>
  key === "SPOTIFY_LOOKUP_CLIENT_ID" || key === "SPOTIFY_LOOKUP_CLIENT_SECRET"
    ? credentials[key]
    : undefined;

describe("Spotify lookup credentials reach the sandbox", () => {
  it("passes both values when both are set", () => {
    assert.deepEqual(spotifyEnv(both), credentials);
    assert.equal(
      sandboxEnv(4174, undefined, both).SPOTIFY_LOOKUP_CLIENT_ID,
      CANARY_ID,
    );
  });

  it("passes nothing when either value is missing", () => {
    const onlyId = (k: string) => (k.endsWith("ID") ? CANARY_ID : undefined);
    const onlySecret = (k: string) =>
      k.endsWith("SECRET") ? CANARY_SECRET : undefined;
    assert.deepEqual(spotifyEnv(onlyId), {});
    assert.deepEqual(spotifyEnv(onlySecret), {});
    assert.deepEqual(
      spotifyEnv(() => ""),
      {},
    );
    const env = sandboxEnv(4174, undefined, onlyId);
    assert.deepEqual(
      Object.keys(env).filter((k) => k.startsWith("SPOTIFY")),
      [],
    );
  });

  it("looks up a known track's id and length with an app-only token", async () => {
    const calls: string[] = [];
    const fake = async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url.includes("/api/token")) {
        assert.match(String(init?.body), /client_credentials/);
        return Response.json({ access_token: "t" });
      }
      return Response.json({
        id: "11dFghVXANMlKmJXsNCbNl",
        duration_ms: 213573,
      });
    };
    const track = await lookupTrack(
      "11dFghVXANMlKmJXsNCbNl",
      credentials,
      fake as typeof fetch,
    );
    assert.deepEqual(track, { id: "11dFghVXANMlKmJXsNCbNl", lengthMs: 213573 });
    assert.equal(calls.length, 2);
  });

  it("never puts a Spotify value in an error or log line", async () => {
    const refuse = async () => new Response("no", { status: 401 });
    await assert.rejects(
      lookupTrack(
        "11dFghVXANMlKmJXsNCbNl",
        {
          SPOTIFY_LOOKUP_CLIENT_ID: CANARY_ID,
          SPOTIFY_LOOKUP_CLIENT_SECRET: CANARY_SECRET,
        },
        refuse as unknown as typeof fetch,
      ),
      (e: Error) =>
        !e.message.includes(CANARY_ID) && !e.message.includes(CANARY_SECRET),
    );
  });

  it("keeps the env file git-ignored and sets no Spotify value in tracked files", () => {
    assert.match(
      readFileSync(".gitignore", "utf8"),
      /^\.sandcastle\/factory\.env$/m,
    );
    const tracked = trackedFiles().filter(
      (f) => f && !f.endsWith(".png") && !f.endsWith("pnpm-lock.yaml"),
    );
    const assigned =
      /SPOTIFY_LOOKUP_CLIENT_(?:ID|SECRET)["']?\s*[:=]\s*["']?[A-Za-z0-9]{16,}/;
    for (const file of tracked) {
      let text = "";
      try {
        text = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      if (file.endsWith("spotifyEnv.test.ts")) continue;
      assert.doesNotMatch(text, assigned, `${file} holds a Spotify value`);
    }
  });

  it("records the lookup-only Spotify rule in the guardrails ledger", () => {
    const ledger = readFileSync("scripts/checks/guardrails.json", "utf8");
    assert.match(ledger, /lookup-only Spotify app/);
    assert.match(readFileSync(".gitleaks.toml", "utf8"), /spotify-lookup/);
  });
});
