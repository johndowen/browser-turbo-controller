import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  linkSettings,
  SETTINGS_FILES,
  settingsPath,
} from "./link-settings.mjs";

const cleanGitEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
  );

const here = fileURLToPath(new URL(".", import.meta.url));

const checkouts = (mainFiles = {}, worktreeFiles = {}) => {
  const root = mkdtempSync(join(tmpdir(), "link-settings-"));
  const main = join(root, "main");
  const worktree = join(root, "wt");
  for (const [dir, files] of [
    [main, mainFiles],
    [worktree, worktreeFiles],
  ]) {
    mkdirSync(join(dir, ".sandcastle"), { recursive: true });
    for (const [name, text] of Object.entries(files)) {
      writeFileSync(join(dir, ".sandcastle", name), text);
    }
  }
  return { main, worktree };
};

describe("linkSettings", () => {
  it("links both settings files in a new worktree to the main checkout's copies", () => {
    const { main, worktree } = checkouts({
      ".env": "A=1",
      "factory.env": "B=1",
    });
    assert.deepEqual(linkSettings(worktree, main), [
      ".sandcastle/.env",
      ".sandcastle/factory.env",
    ]);
    const link = join(worktree, ".sandcastle/.env");
    assert.ok(lstatSync(link).isSymbolicLink());
    assert.equal(readlinkSync(link), join(main, ".sandcastle/.env"));
  });

  it("shows a changed token in the main checkout's file to the linked worktree", () => {
    const { main, worktree } = checkouts({ ".env": "A=1" });
    linkSettings(worktree, main);
    writeFileSync(join(main, ".sandcastle/.env"), "A=2");
    assert.equal(
      readFileSync(join(worktree, ".sandcastle/.env"), "utf8"),
      "A=2",
    );
  });

  it("keeps a worktree's own file", () => {
    const { main, worktree } = checkouts({ ".env": "A=1" }, { ".env": "own" });
    assert.deepEqual(linkSettings(worktree, main), []);
    assert.equal(
      readFileSync(join(worktree, ".sandcastle/.env"), "utf8"),
      "own",
    );
  });

  it("skips a file the main checkout does not have, and the main checkout itself", () => {
    const { main, worktree } = checkouts({ ".env": "A=1" });
    assert.deepEqual(linkSettings(worktree, main), [".sandcastle/.env"]);
    assert.deepEqual(linkSettings(main, main), []);
  });
});

describe("settings files from the repository root", () => {
  it("the loop reads the same file the link hook linked, from the repository root", () => {
    const { main, worktree } = checkouts({ ".env": "GH_TOKEN=x" });
    linkSettings(worktree, main);
    const read = settingsPath(".sandcastle/.env", worktree);
    assert.equal(read, join(worktree, ".sandcastle/.env"));
    assert.equal(readFileSync(read, "utf8"), "GH_TOKEN=x");
  });

  it("refuses a file the hook does not link", () => {
    assert.throws(() => settingsPath("factory/.sandcastle/.env", "/r"));
  });

  it("git-ignores every link wherever the hook creates it", () => {
    const repo = join(mkdtempSync(join(tmpdir(), "link-ignore-")), "r");
    mkdirSync(repo);
    spawnSync("git", ["init", "-q"], { cwd: repo, env: cleanGitEnv() });
    const ignore = readFileSync(join(here, "../../../.gitignore"), "utf8");
    writeFileSync(join(repo, ".gitignore"), ignore);
    for (const file of SETTINGS_FILES) {
      mkdirSync(join(repo, dirname(file)), { recursive: true });
      writeFileSync(join(repo, file), "A=1");
    }
    const status = spawnSync("git", ["status", "--porcelain", "-uall"], {
      cwd: repo,
      env: cleanGitEnv(),
      encoding: "utf8",
    }).stdout;
    assert.equal(status.includes(".sandcastle/.env"), false, status);
    assert.equal(status.includes("factory.env"), false, status);
  });
});
