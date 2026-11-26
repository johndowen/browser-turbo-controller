import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { runSecretScan } from "./secretScan.ts";

const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);
const hasGitleaks = !spawnSync("gitleaks", ["--version"], { stdio: "ignore" })
  .error;

describe("runSecretScan", () => {
  it("passes without calling an agent when the scan is clean", async () => {
    let fixes = 0;
    const result = await runSecretScan({
      retries: 2,
      scan: () => ({ ok: true, tail: "" }),
      runFixer: async () => {
        fixes++;
      },
    });
    assert.equal(result.pass, true);
    assert.equal(fixes, 0);
  });

  it("sends a finding to an agent, then scans again", async () => {
    const notes: string[] = [];
    let scans = 0;
    const result = await runSecretScan({
      retries: 2,
      scan: () => {
        scans++;
        return scans === 1
          ? { ok: false, tail: "RuleID: generic-api-key" }
          : { ok: true, tail: "" };
      },
      runFixer: async (n) => {
        notes.push(n);
      },
    });
    assert.equal(result.pass, true);
    assert.deepEqual(notes, ["RuleID: generic-api-key"]);
  });

  it("fails after the agent retries run out", async () => {
    const result = await runSecretScan({
      retries: 1,
      scan: () => ({ ok: false, tail: "still leaking" }),
      runFixer: async () => {},
    });
    assert.equal(result.pass, false);
    assert.match(result.summary, /still leaking/);
  });
});

describe("repo secret scan", {
  skip: !hasGitleaks && "gitleaks not installed",
}, () => {
  it("reports no findings over this branch", () => {
    const scan = spawnSync("node", ["factory/scripts/ci/secret-scan.mjs"], {
      encoding: "utf8",
    });
    assert.equal(scan.status, 0, scan.stdout + scan.stderr);
  });

  it("still fails a finding that is not in the allowlist", () => {
    const dir = mkdtempSync(join(tmpdir(), "secret-new-"));
    try {
      const git = (...a: string[]) =>
        spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], {
          cwd: dir,
          env: cleanEnv,
        });
      git("init", "-q");
      const value = ["zq9x8w7v", "6u5t4s3r2p1"].join("");
      writeFileSync(
        join(dir, "a.ts"),
        `const c = { MY_API_TOKEN: "${value}" };\n`,
      );
      writeFileSync(join(dir, ".gitleaksignore"), "# nothing allowed\n");
      git("add", ".");
      git("commit", "-qm", "x");
      const scan = spawnSync(
        "node",
        [join(process.cwd(), "factory/scripts/ci/secret-scan.mjs")],
        { cwd: dir, encoding: "utf8", env: cleanEnv },
      );
      assert.equal(scan.status, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
