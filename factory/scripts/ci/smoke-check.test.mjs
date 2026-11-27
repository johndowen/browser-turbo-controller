import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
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
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
