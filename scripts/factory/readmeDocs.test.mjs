import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { FIXTURE_PROJECT } from "../../node_modules/@johndowen/software-factory/factory/scripts/factory/tree-test.mjs";

const readme = readFileSync("scripts/factory/README.md", "utf8");

describe("this project's factory README and instructions", () => {
  it("says in one place that the two Port values go in `.sandcastle/.env`, and that without them nothing is sent", () => {
    const paras = readme
      .split("\n")
      .filter(
        (l) => l.includes("PORT_CLIENT_ID") && l.includes(".sandcastle/.env"),
      );
    assert.equal(paras.length, 1);
    assert.match(
      paras[0],
      /Without them it logs one line at start, sends nothing/,
    );
  });

  it("describes how to upgrade the pinned factory version", () => {
    assert.match(readme, /## Upgrading the factory/);
    assert.match(readme, /one change/);
    assert.match(readme, /refuses to start/);
  });

  it("names the per-step watchdog settings", () => {
    assert.match(readme, /FACTORY_SILENCE_SECONDS_IMPLEMENTER/);
    assert.match(readme, /FACTORY_MAX_SECONDS_RED_TEST/);
  });

  it("CLAUDE.md points at the door rule where it lives", () => {
    const md = readFileSync("CLAUDE.md", "utf8");
    assert.match(md, /door rule lives in `factory\/scripts\/ci\/door\.mjs`/);
  });

  it("says in one place how to write a fake secret", () => {
    assert.equal(
      readme.match(/## Writing a fake secret in a test/g)?.length,
      1,
    );
    assert.match(readme, /low-entropy placeholder/);
  });

  it("describes the WORKING, DONE and STOPPED verdict line", () => {
    assert.match(readme, /The verdict line/);
    assert.match(readme, /WORKING: <agent> on #<ticket>/);
    assert.match(readme, /DONE: ready to ship/);
    assert.match(readme, /STOPPED: <the error line>/);
  });

  it("says what counts as a failure, says a failed CI run is not one, and says where incidents are recorded", () => {
    assert.match(readme, /What counts as a failure/);
    assert.match(readme, /failing production health check/);
    assert.match(readme, /`fix` pull request/);
    assert.match(readme, /failed "CI and deploy" run is not a failure/);
    assert.match(readme, /GitHub issues labelled `incident`/);
  });

  it("opens no incident from a failed pipeline run and names none of the retired branch or workflow words", () => {
    assert.doesNotMatch(readme, /workflow_run|failed-run/);
    assert.doesNotMatch(
      readme,
      new RegExp(["rel" + "ease", "pro" + "mote"].join("|"), "i"),
    );
  });
});

it("stands alone: the tree tests run against a shipped fixture project", () => {
  assert.equal(FIXTURE_PROJECT, "factory/fixture-project");
});
