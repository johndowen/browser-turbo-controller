import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { smokeCheck } from "./smoke-check.mjs";
import { pipelineText } from "./workflowText.mjs";

const ci = pipelineText();
const json = (b, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => b,
});

describe("smoke check", () => {
  it("A test shows a smoke check runs after each deploy and fails the run when the live site does not answer successfully within a short time limit", async () => {
    assert.match(ci, /smoke:\n(?:.*\n)*?\s+needs: deploy/);
    assert.match(ci, /smoke-check\.mjs/);
    const down = await smokeCheck({
      url: "https://x.test/",
      fetcher: async () => json({}, 503),
    });
    assert.equal(down.ok, false);
    const hung = await smokeCheck({
      url: "https://x.test/",
      timeoutMs: 20,
      fetcher: (_u, { signal }) =>
        new Promise((_r, rej) => {
          const t = setTimeout(() => {}, 1000);
          signal.addEventListener("abort", () => {
            clearTimeout(t);
            rej(new Error("timed out"));
          });
        }),
    });
    assert.equal(hung.ok, false);
    assert.equal(
      (
        await smokeCheck({
          url: "https://x.test/",
          fetcher: async () => json({}),
        })
      ).ok,
      true,
    );
  });

  it("A test shows the smoke check also confirms the live site is serving the deployed commit when the site exposes one", async () => {
    const serving = (commit) => async (u) =>
      u.endsWith("/version.json") ? json({ commit }) : json({});
    assert.equal(
      (
        await smokeCheck({
          url: "https://x.test/",
          sha: "abc",
          fetcher: serving("abc"),
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await smokeCheck({
          url: "https://x.test/",
          sha: "abc",
          fetcher: serving("old"),
        })
      ).ok,
      false,
    );
    const none = async (u) =>
      u.endsWith("/version.json") ? json({}, 404) : json({});
    assert.equal(
      (await smokeCheck({ url: "https://x.test/", sha: "abc", fetcher: none }))
        .ok,
      true,
    );
  });

  it("A test shows the pipeline no longer calls any live Clerk check, and no workflow, script, test or document for the live Clerk check remains (the live spec, its workflow, its harness and their tests are removed)", () => {
    assert.doesNotMatch(ci, /live-check/);
    for (const f of [
      ".github/workflows/live-check.yml",
      "live/clerk.spec.ts",
      "scripts/ci/live-check.mjs",
      "scripts/ci/live-check.test.mjs",
    ])
      assert.throws(() => readFileSync(f), f);
    assert.doesNotMatch(
      readFileSync("README.md", "utf8"),
      /live-check|live Clerk check/,
    );
    assert.doesNotMatch(readFileSync("CLAUDE.md", "utf8"), /live check runs/);
  });

  it("The README says in one place how to refresh the recorded responses by hand from Clerk, and what runs after a deploy", () => {
    const readme = readFileSync("README.md", "utf8");
    assert.match(readme, /refresh the recorded responses/i);
    assert.match(readme, /smoke check/i);
  });
});
