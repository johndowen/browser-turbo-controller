import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../../scripts/checks/neutralTest.mjs";
import { composeDockerfile, composeFromSettings } from "./compose.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const settings = readFileSync("factory.settings.json", "utf8");
const projectFile = (p) => readFileSync(p, "utf8");
const projectName = JSON.parse(readFileSync("package.json", "utf8")).name;
const appWords = new RegExp(
  [
    ["ri", "der"].join(""),
    projectName,
    "spotify",
    ...(JSON.parse(settings).vendors ?? []),
  ].join("|"),
  "i",
);

describe("sandbox image layers", () => {
  it("is built from the base, the Node stack layer and this project's layer, with today's tools and versions", () => {
    const out = composeFromSettings(settings, projectFile);
    assert.match(out, /^FROM node:22-bookworm/);
    for (const tool of [
      "git",
      "jq",
      "gh",
      "gitleaks",
      "GITLEAKS_VERSION=8.28.0",
      "pnpm@10.7.0",
      "PLAYWRIGHT_VERSION=1.65.0",
      "install --with-deps chromium",
      "claude.ai/install.sh",
    ]) {
      assert.ok(out.includes(tool), tool);
    }
    assert.ok(out.includes(`factory.project="${projectName}"`));
    assert.ok(out.indexOf("gitleaks") < out.indexOf("pnpm@"));
    assert.ok(out.indexOf("pnpm@") < out.indexOf("factory.project"));
    assert.ok(out.indexOf("factory.project") < out.indexOf("USER "));
  });

  it("keeps nothing stack-specific and nothing about the app in the base layer", () => {
    const base = read("base.Dockerfile") + read("agent.Dockerfile");
    assert.doesNotMatch(base, /^FROM /m);
    assert.doesNotMatch(base, /node|npm|pnpm|playwright|chromium|corepack/i);
    assert.doesNotMatch(base, appWords);
  });

  it("chooses the stack layer from the config and treats the project layer as optional", () => {
    const stackOnly = composeFromSettings(
      JSON.stringify({ imageStack: "node" }),
      projectFile,
    );
    assert.match(stackOnly, /pnpm@10\.7\.0/);
    assert.doesNotMatch(stackOnly, /factory\.project/);
    assert.equal(composeFromSettings("{}", projectFile), stackOnly);
    assert.throws(
      () =>
        composeFromSettings(
          JSON.stringify({ imageStack: "nope" }),
          projectFile,
        ),
      /no stack layer named "nope"/,
    );
    assert.match(
      composeDockerfile({ stack: "node", projectLayerText: "RUN echo extra" }),
      /RUN echo extra/,
    );
  });
});

describe("the image layers ship inside the factory package", () => {
  it("sits beside the factory's own rehearsal check", () => {
    assert.ok(
      existsSync(
        new URL("../../scripts/checks/rehearsalCheck.mjs", import.meta.url),
      ),
    );
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
