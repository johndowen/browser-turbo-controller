import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "CREATE", rowCount: 0 });

const worker = (await import("./worker.js").catch(() => undefined))?.default;
const factoryRoot = dirname(
  createRequire(import.meta.url).resolve(
    "@johndowen/software-factory/package.json",
  ),
);
const { smokeCheck } = await import(
  pathToFileURL(
    join(factoryRoot, "factory", "scripts", "ci", "smoke-check.mjs"),
  ).href
);

const webDir = fileURLToPath(new URL("../../../web/", import.meta.url));
const dist = mkdtempSync(join(webDir, "dist-1442-"));
const head = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: webDir,
  encoding: "utf8",
}).trim();
const other = "b".repeat(40);

before(() => {
  execFileSync(
    "pnpm",
    [
      "exec",
      "vite",
      "build",
      "--outDir",
      relative(webDir, dist),
      "--emptyOutDir",
    ],
    {
      cwd: webDir,
      env: { ...process.env, GITHUB_SHA: other },
      stdio: "ignore",
      timeout: 50_000,
    },
  );
});

after(() => rmSync(dist, { recursive: true, force: true }));

const assets = {
  async fetch(request: Request) {
    const path = new URL(request.url).pathname;
    const file = join(dist, path);
    if (path !== "/" && existsSync(file) && !file.endsWith("/")) {
      const type = path.endsWith(".json") ? "application/json" : "text/plain";
      return new Response(readFileSync(file), {
        headers: { "content-type": type },
      });
    }
    return new Response(readFileSync(join(dist, "index.html")), {
      headers: { "content-type": "text/html" },
    });
  },
};
const call = async (path: string) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const res = await worker.fetch(new Request(`https://btc.example${path}`), {
    ASSETS: assets,
  });
  return { res, text: await res.text() };
};

describe("1442", () => {
  test("1442-S1 the build writes version.json with HEAD, not GITHUB_SHA", async () => {
    assert.ok(existsSync(join(dist, "version.json")), "version.json exists");
    const body = JSON.parse(readFileSync(join(dist, "version.json"), "utf8"));
    assert.equal(body.commit, head);
    const fetcher = async () => Response.json(body);
    const ok = await smokeCheck({
      url: "https://btc.example/",
      sha: head,
      fetcher,
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.reason, `the live site serves the deployed commit ${head}`);
    const bad = await smokeCheck({
      url: "https://btc.example/",
      sha: other,
      fetcher,
    });
    assert.equal(bad.ok, false);
  });

  test("1442-S2 the worker serves /version.json as JSON with the commit", async () => {
    const { res, text } = await call("/version.json");
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type")?.startsWith("application/json"));
    assert.equal(JSON.parse(text).commit, head);
  });

  test("1442-S3 paths with no file still answer index.html, /api/nope 404", async () => {
    const index = readFileSync(join(dist, "index.html"), "utf8");
    for (const path of ["/rides/does-not-exist", "/"]) {
      const { res, text } = await call(path);
      assert.equal(res.status, 200);
      assert.equal(text, index);
    }
    const nope = await call("/api/nope");
    assert.equal(nope.res.status, 404);
  });
});
