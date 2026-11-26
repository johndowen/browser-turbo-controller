import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { INSTALL_ARGS, installDeps } from "./install-deps.mjs";

const node = process.execPath;

describe("installDeps", () => {
  it("stops an install that runs past its timeout and names the ticket", async () => {
    const lines = [];
    const started = Date.now();
    const result = await installDeps({
      ticket: "552",
      command: node,
      args: ["-e", "setInterval(() => {}, 1000)"],
      timeoutMs: 300,
      log: (l) => lines.push(l),
    });
    assert.equal(result.timedOut, true);
    assert.notEqual(result.status, 0);
    assert.ok(Date.now() - started < 5000);
    assert.ok(lines.some((l) => l.includes("#552") && l.includes("timed out")));
  });

  it("kills the children of a hung install too", async () => {
    const dir = mkdtempSync(join(tmpdir(), "inst-"));
    const pidFile = join(dir, "pid");
    const child = `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(()=>{},1000)`;
    await installDeps({
      ticket: "1",
      command: node,
      args: [
        "-e",
        `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], {stdio:'ignore'}); setInterval(()=>{},1000)`,
      ],
      timeoutMs: 800,
      log: () => {},
    });
    const pid = Number(readFileSync(pidFile, "utf8"));
    await new Promise((r) => setTimeout(r, 200));
    const alive = (() => {
      try {
        process.kill(pid, 0);
        return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
      } catch {
        return false;
      }
    })();
    assert.equal(alive, false);
  });

  it("never waits for input: CI is set, stdin is closed and the purge prompt is off", async () => {
    assert.ok(INSTALL_ARGS.includes("--config.confirmModulesPurge=false"));
    const result = await installDeps({
      ticket: "550",
      command: node,
      args: [
        "-e",
        "if (process.env.CI !== 'true') process.exit(3); process.stdin.on('end', () => process.exit(0)); process.stdin.resume()",
      ],
      timeoutMs: 5000,
      log: () => {},
    });
    assert.equal(result.timedOut, false);
    assert.equal(result.status, 0);
  });

  it("reports a failed install with the ticket and a non-zero status", async () => {
    const lines = [];
    const result = await installDeps({
      ticket: "550",
      command: node,
      args: ["-e", "process.exit(2)"],
      log: (l) => lines.push(l),
    });
    assert.equal(result.status, 2);
    assert.ok(lines.some((l) => l.includes("#550") && l.includes("failed")));
  });

  it("keeps the uncommitted work in the worktree", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wt-"));
    writeFileSync(join(dir, "wip.txt"), "unsaved");
    await installDeps({
      ticket: "550",
      cwd: dir,
      command: node,
      args: ["-e", "0"],
      log: () => {},
    });
    assert.equal(readFileSync(join(dir, "wip.txt"), "utf8"), "unsaved");
  });
});
