import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const read = (p) => readFileSync(p, "utf8");
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    if (n === "node_modules" || n === "dist") return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const server = walk("packages/server").filter(
  (f) =>
    /\.(ts|mjs|json|toml)$/.test(f) &&
    !f.endsWith("noScheduledJobs1292.test.mjs"),
);
const found = (names) =>
  server.filter((f) =>
    names.some((n) => new RegExp(`\\b${n}\\b`).test(read(f))),
  );

describe("1292-S1 no cron is declared", () => {
  it("1292-S1 vercel.json has no crons and wrangler.toml clears them", () => {
    const vercel = JSON.parse(read("packages/server/vercel.json"));
    assert.ok(!vercel.crons || vercel.crons.length === 0);
    const toml = read("packages/server/cloud/cloudflare/wrangler.toml");
    assert.doesNotMatch(toml, /\d+ \d+ \* \* \*/);
    assert.match(toml, /\[triggers\]\s*\n\s*crons\s*=\s*\[\s*\]/);
  });
});

describe("1292-S2 the purge code is gone", () => {
  it("1292-S2 no purge name appears under packages/server", () => {
    assert.deepEqual(
      found([
        "handlePurgeRideFiles",
        "handlePurge",
        "purgeMarkers",
        "purgePlanMarkers",
        "purgeExpired",
        "runPurge",
        "CRON_SECRET",
      ]),
      [],
    );
  });
  it("1292-S2 the purge endpoints do not exist and the worker has no scheduled handler", () => {
    assert.ok(!existsSync("packages/server/api/purge-ride-files.ts"));
    assert.ok(!existsSync("packages/server/api/purge-workouts.ts"));
    assert.doesNotMatch(
      read("packages/server/cloud/cloudflare/worker.ts"),
      /\bscheduled\b/,
    );
  });
});

describe("1292-S3 nothing only the purge used remains", () => {
  it("1292-S3 the helpers are not defined or exported", () => {
    assert.deepEqual(
      found([
        "neonWorkoutsDb",
        "neonPlansDb",
        "neonRidesDb",
        "MARKER_MS",
        "ORPHAN_GRACE_MS",
        "allPointers",
      ]),
      [],
    );
  });
});

describe("1292-S6 the docs describe no job", () => {
  it("1292-S6 README and docs name no purge endpoint, CRON_SECRET or nightly job", () => {
    const files = ["README.md", ...walk("docs")];
    const bad = files.filter((f) =>
      /\/api\/purge-|CRON_SECRET|\b(daily|nightly) (job|purge|clean)/i.test(
        read(f),
      ),
    );
    assert.deepEqual(bad, []);
  });
});

describe("1292-S5 the job cases are gone from workerJobs1139", () => {
  it("1292-S5 only 1139-S1 remains and nothing refers to scheduled or a cron", () => {
    const t = read("packages/server/cloud/cloudflare/workerJobs1139.test.ts");
    assert.match(t, /1139-S1/);
    assert.doesNotMatch(t, /1139-S[234]|scheduled|cron/i);
  });
});

describe("1292-S10 the purge routes answer 404", () => {
  it("1292-S10 the worker routes name no purge path", () => {
    const w = read("packages/server/cloud/cloudflare/worker.ts");
    assert.doesNotMatch(w, /purge-workouts|purge-ride-files/);
  });
});
