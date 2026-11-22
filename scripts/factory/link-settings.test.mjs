import assert from "node:assert/strict";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { linkSettings } from "./link-settings.mjs";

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
