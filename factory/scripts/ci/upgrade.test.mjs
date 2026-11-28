import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { mergeDecision } from "./door.mjs";
import { parseUpgrade, upgradeHold } from "./upgrade.mjs";

const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
const SCOPE = settings.factoryPackage.scope;
const PKG = `${SCOPE}/software-factory`;
const bump = (a, b) => `Bump ${PKG} from ${a} to ${b}`;
const cleanEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
  );
const door = join(import.meta.dirname, "door.mjs");
const green = [{ name: "ci", bucket: "pass" }];

function decide({ title, checks }) {
  const dir = mkdtempSync(join(tmpdir(), "upgrade-"));
  const git = (...a) => execFileSync("git", a, { cwd: dir, env: cleanEnv() });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@e.test");
  git("config", "user.name", "t");
  writeFileSync(
    join(dir, "factory.settings.json"),
    JSON.stringify({ factoryPackage: { scope: SCOPE } }),
  );
  writeFileSync(join(dir, "package.json"), "{}");
  git("add", ".");
  git("commit", "-qm", "base");
  git("checkout", "-qb", "dependabot/x");
  writeFileSync(join(dir, "package.json"), '{"a":1}');
  git("commit", "-qam", "bump");
  return execFileSync("node", [door, "--decide", "main"], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...cleanEnv(),
      PR_TITLE: title,
      PR_BODY: "Door: two-way. A revert undoes it.",
      CHECKS_JSON: JSON.stringify(checks),
    },
  }).trim();
}

describe("the Dependabot configuration for the pinned factory", () => {
  const yml = readFileSync(".github/dependabot.yml", "utf8");
  it("opens npm upgrade pull requests, one of its own for the factory package", () => {
    assert.match(yml, /package-ecosystem: npm/);
    assert.match(yml, new RegExp(`exclude-patterns:\\s*\\n\\s*- "${PKG}"`));
  });
  it("has a private registry entry for npm.pkg.github.com reading a Dependabot secret", () => {
    assert.match(yml, /type: npm-registry/);
    assert.match(yml, /url: https:\/\/npm\.pkg\.github\.com/);
    assert.match(yml, /token: \$\{\{secrets\.FACTORY_PACKAGES_READ_TOKEN\}\}/);
    assert.doesNotMatch(yml, /secrets\.FACTORY_PACKAGES_TOKEN\b/);
  });
  it("commits an .npmrc that names the scope's registry and holds no token", () => {
    const rc = readFileSync(".npmrc", "utf8");
    assert.match(
      rc,
      new RegExp(`^${SCOPE}:registry=https://npm\\.pkg\\.github\\.com$`, "m"),
    );
    assert.doesNotMatch(rc, /_authToken|ghp_|github_pat_/);
  });
});

describe("classifying a factory upgrade", () => {
  it("tells patch, minor and major apart", () => {
    assert.equal(parseUpgrade(bump("1.2.3", "1.2.4"), PKG).kind, "patch");
    assert.equal(parseUpgrade(bump("1.2.3", "1.3.0"), PKG).kind, "minor");
    assert.equal(parseUpgrade(bump("1.2.3", "2.0.0"), PKG).kind, "major");
  });
  it("treats a downgrade as a change that needs the owner", () => {
    assert.ok(upgradeHold(bump("1.2.3", "1.2.2"), PKG));
  });
  it("ignores other pull requests", () => {
    assert.equal(parseUpgrade("Bump left-pad from 1.0.0 to 2.0.0", PKG), null);
    assert.equal(upgradeHold("RALPH: something", PKG), null);
  });
});

describe("ship decides a factory upgrade with the unchanged door rule", () => {
  it("merges a patch upgrade once CI is green", () => {
    assert.match(
      decide({ title: bump("1.2.3", "1.2.4"), checks: green }),
      /^merge:/,
    );
  });
  it("merges a minor upgrade once CI is green", () => {
    assert.match(
      decide({ title: bump("1.2.3", "1.3.0"), checks: green }),
      /^merge:/,
    );
  });
  it("holds a major upgrade for the owner and says why", () => {
    const d = decide({ title: bump("1.2.3", "2.0.0"), checks: green });
    assert.match(
      d,
      /^hold: Major factory upgrade 1\.2\.3 to 2\.0\.0, left open for the owner/,
    );
  });
  it("never merges on red CI, even for a patch", () => {
    const d = decide({
      title: bump("1.2.3", "1.2.4"),
      checks: [{ name: "Checks / Repo checks", bucket: "fail" }],
    });
    assert.match(d, /^block: Red CI, not merging: Checks \/ Repo checks/);
  });
  it("waits while the project's own tests are still running", () => {
    assert.match(
      decide({
        title: bump("1.2.3", "1.2.4"),
        checks: [{ name: "ci", bucket: "pending" }],
      }),
      /^wait:/,
    );
  });
  it("leaves the door rule to door.mjs: the same verdict as mergeDecision", () => {
    assert.equal(
      mergeDecision({ files: ["package.json"], checks: green, body: null })
        .action,
      "merge",
    );
  });
});

describe("rolling back is one change", () => {
  it("the pinned version is read from one field of factory.settings.json, so a revert of that line restores the previous behaviour", () => {
    const ci = readFileSync(".github/workflows/ci.yml", "utf8");
    assert.match(ci, /c\.version/);
    assert.doesNotMatch(ci, /software-factory@\d/);
    assert.equal(
      parseUpgrade(bump("1.3.0", "1.2.3"), PKG).kind,
      "major",
      "a manual rollback is never mistaken for an automatic upgrade",
    );
  });
});
