import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  precommitCommands,
  readProjectConfig,
  selectGates,
} from "../scripts/config/projectConfig.mjs";
import { ship } from "../scripts/factory/ship.mjs";
import { fixtureFile } from "../scripts/factory/tree-test.mjs";
import { stepsFor } from "../scripts/factory/verify-export.mjs";
import { type Gate, gates, runGates } from "./gates.ts";
import { type Issue, runTicket, type StageCall } from "./loop.ts";
import { readOutcome, writeOutcome } from "./outcome.ts";

type ProjectConfig = ReturnType<typeof readProjectConfig>;

const fixtureDir = fileURLToPath(
  new URL("../scripts/config/fixtures/npm-project/", import.meta.url),
);
const fixtureConfigFile = join(fixtureDir, "factory.settings.json");
const ownConfigFile = fileURLToPath(
  new URL("../../factory.settings.json", import.meta.url),
);

const CLEAN_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: CLEAN_ENV,
  }).trim();
}

function runIn(cwd: string, command: string) {
  const r = spawnSync("bash", ["-c", command], { cwd, encoding: "utf8" });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

function buildPasses(cwd: string, ran: string[]): Gate {
  return {
    name: "build-passes",
    check() {
      ran.push("build-passes");
      const r = runIn(cwd, "npm run build");
      return { pass: r.status === 0, reason: r.out.trim() };
    },
  };
}

type Tracker = {
  issues: { number: number; title: string; labels: string[] }[];
};

describe("the core runs a ticket on a fixture project from its config alone", () => {
  let config: ProjectConfig;
  let root: string;
  let origin: string;
  let work: string;
  let ghLog: string;
  let picked: Tracker["issues"];

  before(() => {
    config = readProjectConfig(fixtureConfigFile);
    root = mkdtempSync(join(tmpdir(), "fixture-project-"));
    origin = join(root, "origin.git");
    work = join(root, "work");
    const bin = join(root, "bin");
    ghLog = join(root, "gh.log");
    git(root, "init", "-q", "--bare", "-b", "main", origin);
    git(root, "clone", "-q", origin, work);
    git(work, "config", "user.email", "t@example.com");
    git(work, "config", "user.name", "t");
    for (const f of ["package.json", "factory.settings.json"])
      copyFileSync(join(fixtureDir, f), join(work, f));
    git(work, "add", ".");
    git(work, "commit", "-qm", "base");
    git(work, "push", "-q", "origin", "main");
    git(work, "checkout", "-qb", "feature/fixture");
    mkdirSync(bin);
    writeFileSync(
      join(bin, "gh"),
      `#!/usr/bin/env bash
echo "$*" >> "${ghLog}"
case "$1 $2" in
  "pr create") echo https://tracker.test/fixture/pull/1 ;;
esac
`,
    );
    chmodSync(join(bin, "gh"), 0o755);
    const tracker: Tracker = {
      issues: [
        { number: 7, title: "Add a greeting", labels: [config.labels.agent] },
        { number: 8, title: "Needs a person", labels: [config.labels.human] },
      ],
    };
    picked = tracker.issues.filter((i) =>
      i.labels.includes(config.labels.agent),
    );
    for (const key of Object.keys(process.env))
      if (key.startsWith("GIT_")) delete process.env[key];
    process.env.FACTORY_CLONE = work;
    process.env.PATH = `${bin}:${process.env.PATH}`;
  });

  it("picks up only the ticket carrying the fixture's own agent label", () => {
    assert.deepEqual(
      picked.map((i) => i.number),
      [7],
    );
  });

  it("runs the fixture's commands, its gates, writes the outcome and opens the pull request", async () => {
    const ticket = picked[0];
    const issue: Issue = {
      id: String(ticket.number),
      title: ticket.title,
      branch: "feature/fixture",
    };
    const stages: string[] = [];
    const ran: string[] = [];
    const selected = selectGates(config, [...gates, buildPasses(work, ran)]);
    const outcomePath = join(root, "fixture.outcome.json");

    const done = await runTicket(
      {
        retries: 0,
        factoryLog: () => {},
        gates: selected,
        runStage: async (call: StageCall) => {
          stages.push(call.name);
          if (call.name !== "implementer") return { commits: [] };
          writeFileSync(join(work, "greeting.txt"), "hello\n");
          git(work, "add", ".");
          git(
            work,
            "commit",
            "-qm",
            `RALPH: ${ticket.title} (#${ticket.number})`,
          );
          return { commits: [{ sha: git(work, "rev-parse", "HEAD") }] };
        },
        gateInput: (i) => ({ issueId: i.id, redRuns: [] }),
      },
      issue,
    );

    assert.deepEqual(stages, ["implementer", "reviewer"]);
    assert.deepEqual(
      done.verdicts.map((v) => [v.gate, v.pass]),
      [
        ["red-before-green", true],
        ["build-passes", true],
      ],
    );
    assert.deepEqual(ran, ["build-passes"]);
    assert.match(done.verdicts[1].reason, /fixture build ok/);

    const checked = runIn(work, config.commands.check);
    assert.equal(checked.status, 0);
    assert.match(checked.out, /fixture tests ok/);

    writeOutcome(outcomePath, { kind: "all-done" });
    assert.deepEqual(readOutcome(outcomePath), { kind: "all-done" });

    const shipped = await ship({ args: ["--open-only"], out: () => {} });
    assert.equal(shipped.ok, true, JSON.stringify(shipped));
    assert.equal(shipped.data.pr, "https://tracker.test/fixture/pull/1");
    const calls = readFileSync(ghLog, "utf8");
    assert.match(calls, /pr create --base main --head feature\/fixture/);
    assert.match(calls, /--title Add a greeting \(#7\)/);
    assert.equal(
      git(origin, "rev-parse", "feature/fixture"),
      git(work, "rev-parse", "HEAD"),
    );
  });

  it("stops at a failing fixture gate and names it", () => {
    const failing: Gate = {
      name: "build-passes",
      check: () => ({ pass: false, reason: "build broke" }),
    };
    const verdicts = runGates(
      { issueId: "7", redRuns: [] },
      selectGates(config, [...gates, failing]),
    );
    assert.deepEqual(
      verdicts.map((v) => [v.gate, v.pass]),
      [
        ["red-before-green", true],
        ["build-passes", false],
      ],
    );
  });
});

describe("the same core runs this app and the fixture with different gates and package managers", () => {
  let own: ProjectConfig;
  let fixture: ProjectConfig;
  before(() => {
    own = readProjectConfig(ownConfigFile);
    fixture = readProjectConfig(fixtureConfigFile);
  });
  const extra: Gate = {
    name: "build-passes",
    check: () => ({ pass: true, reason: "" }),
  };

  it("selects different gates from the one list the core offers", () => {
    const names = (c: ProjectConfig) =>
      selectGates(c, [...gates, extra]).map((g) => g.name);
    assert.deepEqual(names(own), ["red-before-green"]);
    assert.deepEqual(names(fixture), ["red-before-green", "build-passes"]);
  });

  it("builds verify and pre-commit steps with each project's package manager", () => {
    assert.match(stepsFor(fixture), /npm ci >/);
    assert.doesNotMatch(stepsFor(fixture), /pnpm/);
    assert.deepEqual(precommitCommands(fixture, { factory: true, app: true }), [
      "npm run lint",
      "npm test",
    ]);
    assert.equal(fixture.packageManager, "npm");
  });
});

describe("the fixture project config is found through fixtureFile", () => {
  it("reads the fixture config shipped with the tree", () => {
    const path = fixtureFile("factory.settings.json");
    assert.match(path, /fixture-project/);
    assert.equal(readProjectConfig(path).packageManager, "npm");
  });
});
