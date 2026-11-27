import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  DEFAULT_MAX_SANDBOXES,
  describeLoad,
  type Load,
  resolveLimit,
  runLimited,
} from "./concurrency.ts";

describe("runLimited", () => {
  it("never runs more than the limit at once with more tickets than the limit, and all finish", async () => {
    let active = 0;
    let peak = 0;
    const loads: Load[] = [];
    const tickets = Array.from({ length: 10 }, (_, i) => i);
    const results = await runLimited(
      tickets,
      3,
      async (n) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return n;
      },
      (l) => loads.push(l),
    );
    assert.equal(peak, 3);
    assert.equal(results.length, 10);
    assert.ok(results.every((r) => r.status === "fulfilled"));
    assert.ok(loads.every((l) => l.running <= 3));
    assert.ok(loads.some((l) => l.waiting > 0));
    assert.deepEqual(loads.at(-1), { limit: 3, running: 0, waiting: 0 });
  });

  it("keeps going when a ticket fails", async () => {
    const results = await runLimited([1, 2, 3], 1, async (n) => {
      if (n === 2) throw new Error("boom");
      return n;
    });
    assert.deepEqual(
      results.map((r) => r.status),
      ["fulfilled", "rejected", "fulfilled"],
    );
  });
});

describe("resolveLimit", () => {
  it("defaults below the CPU count Docker reports", () => {
    for (const cpus of [2, 4, 8, 16]) {
      assert.ok(resolveLimit(undefined, cpus) < cpus);
    }
    assert.equal(resolveLimit(undefined, 16), DEFAULT_MAX_SANDBOXES);
  });

  it("honours an override but never reaches the CPU count", () => {
    assert.equal(resolveLimit("2", 16), 2);
    assert.equal(resolveLimit("50", 8), 7);
    assert.equal(resolveLimit("junk", 16), DEFAULT_MAX_SANDBOXES);
    assert.equal(resolveLimit(undefined, 1), 1);
  });
});

describe("describeLoad", () => {
  it("shows running and waiting", () => {
    assert.equal(
      describeLoad(JSON.stringify({ limit: 4, running: 4, waiting: 6 })),
      "sandboxes: 4 running, 6 waiting (limit 4)",
    );
    assert.equal(describeLoad(undefined), "sandboxes: none running");
  });
});

describe("factory install hook", () => {
  it("runs install-deps.mjs with the ticket and never a bare pnpm install", () => {
    const main = readFileSync(
      new URL("../../.sandcastle/main.ts", import.meta.url),
      "utf8",
    );
    assert.match(
      main,
      /node \$\{factoryRel\("scripts\/factory\/install-deps\.mjs"\)\} \$\{ticket\}/,
    );
    const hook = main.slice(main.indexOf("onSandboxReady"));
    assert.doesNotMatch(
      hook.slice(0, hook.indexOf("timeoutMs")),
      /factoryFile\(/,
      "a command run inside the sandbox must not name a host path",
    );
    assert.doesNotMatch(main, /command: "pnpm install/);
    assert.match(main, /hooks: hooksFor\(issue\.id\)/);
  });
});
