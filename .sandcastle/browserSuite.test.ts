import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  browserSuiteEnabled,
  CI_IS_THE_GATE,
  runBrowserSuite,
  type ShardResult,
  shardCommand,
  shardDirs,
} from "./browserSuite.ts";

const green = (n: number): ShardResult[] =>
  Array.from({ length: n }, (_, i) => ({ shard: i + 1, ok: true, tail: "" }));

describe("runBrowserSuite", () => {
  it("runs every shard once and passes without calling an agent", async () => {
    let totals: number[] = [];
    let fixes = 0;
    const result = await runBrowserSuite({
      retries: 2,
      runShards: async (n) => {
        totals = [...totals, n];
        return green(n);
      },
      runFixer: async () => {
        fixes++;
      },
    });
    assert.equal(result.pass, true);
    assert.deepEqual(totals, [4]);
    assert.equal(fixes, 0);
  });

  it("sends a failing shard's output to an agent, then runs the suite again", async () => {
    const notes: string[] = [];
    let runs = 0;
    const result = await runBrowserSuite({
      retries: 2,
      runShards: async (n) => {
        runs++;
        const r = green(n);
        if (runs === 1) r[1] = { shard: 2, ok: false, tail: "boom in ride" };
        return r;
      },
      runFixer: async (n) => {
        notes.push(n);
      },
    });
    assert.equal(result.pass, true);
    assert.equal(runs, 2);
    assert.equal(notes.length, 1);
    assert.match(
      notes[0] ?? "",
      /Shard 2 of 4 failed \(results in test-results-2\):\nboom in ride/,
    );
  });

  it("reports failure after the agent retries run out", async () => {
    let fixes = 0;
    const result = await runBrowserSuite({
      retries: 1,
      runShards: async (n) => {
        const r = green(n);
        r[0] = { shard: 1, ok: false, tail: "still red" };
        return r;
      },
      runFixer: async () => {
        fixes++;
      },
    });
    assert.equal(result.pass, false);
    assert.equal(fixes, 1);
    assert.match(result.summary, /still red/);
  });
});

describe("final suite environment", () => {
  it("runs each shard inside the sandbox image on docker, not on the host", () => {
    const c = shardCommand("docker", "img:1", "/w", 2, 4, 4202);
    assert.equal(c.command, "docker");
    assert.ok(c.args.includes("img:1"));
    assert.ok(c.args.includes("--shard=2/4"));
    assert.ok(c.args.includes("/w:/home/agent/workspace"));
  });

  it("stops with the environment as the cause when every shard fails to launch the browser", async () => {
    let fixes = 0;
    let runs = 0;
    const lines: string[] = [];
    const result = await runBrowserSuite({
      retries: 2,
      log: (l) => lines.push(l),
      runShards: async (n) => {
        runs++;
        return Array.from({ length: n }, (_, i) => ({
          shard: i + 1,
          ok: false,
          tail: "error while loading shared libraries: libnspr4.so: cannot open shared object file",
        }));
      },
      runFixer: async () => {
        fixes++;
      },
    });
    assert.equal(result.pass, false);
    assert.equal(fixes, 0);
    assert.equal(runs, 1);
    assert.match(lines.join("\n"), /environment is the cause/);
  });

  it("still sends an assertion failure to the fixer agent", async () => {
    let fixes = 0;
    let runs = 0;
    await runBrowserSuite({
      retries: 1,
      runShards: async (n) => {
        runs++;
        return Array.from({ length: n }, (_, i) => ({
          shard: i + 1,
          ok: runs > 1,
          tail: "expect(received).toBe(expected)",
        }));
      },
      runFixer: async () => {
        fixes++;
      },
    });
    assert.equal(fixes, 1);
  });
});

describe("shard output folders", () => {
  const env = (shard: number) => {
    const a = shardCommand("docker", "img", "/w", shard, 4, 4200 + shard).args;
    return a.filter(
      (x) =>
        x.startsWith("E2E_OUTPUT_DIR=") ||
        x.startsWith("PLAYWRIGHT_HTML_OUTPUT_DIR="),
    );
  };

  it("gives no two shards the same results or artifacts folder", () => {
    const all = [1, 2, 3, 4].flatMap(env);
    assert.equal(all.length, 8);
    assert.equal(new Set(all).size, 8);
  });

  it("names the shard in its folder and in the report sent to the fixer", async () => {
    assert.equal(shardDirs(3).results, "test-results-3");
    assert.ok(env(3).includes("E2E_OUTPUT_DIR=test-results-3"));
    const notes: string[] = [];
    await runBrowserSuite({
      retries: 1,
      runShards: async (n) => {
        const r = green(n);
        if (notes.length === 0) r[2] = { shard: 3, ok: false, tail: "x" };
        return r;
      },
      runFixer: async (n) => {
        notes.push(n);
      },
    });
    assert.match(notes[0] ?? "", /test-results-3/);
  });

  it("ignores every shard folder in git so none leaves uncommitted files", () => {
    const ignore = readFileSync(".gitignore", "utf8").split("\n");
    assert.ok(ignore.includes("test-results*/"));
    assert.ok(ignore.includes("playwright-report*/"));
  });
});

describe("the final browser suite setting", () => {
  it("is off by default and says CI is the gate", () => {
    assert.equal(browserSuiteEnabled(undefined), false);
    assert.equal(browserSuiteEnabled("off"), false);
    assert.match(CI_IS_THE_GATE, /CI is the gate/);
  });
  it("turns on with FACTORY_BROWSER_SUITE=on", () => {
    assert.equal(browserSuiteEnabled("on"), true);
  });
});
