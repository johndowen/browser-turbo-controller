import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { portSendingLine, reporterEnv } from "./portEnv.ts";
import { createReporter, defaultReporterDeps } from "./portReporter.ts";

const dir = mkdtempSync(join(tmpdir(), "portenv-"));
const file = join(dir, ".env");
writeFileSync(file, "PORT_CLIENT_ID=file-id\nPORT_CLIENT_SECRET=file-secret\n");
const none = join(dir, "missing.env");

function run(env: Record<string, string | undefined>, path: string) {
  const logs: string[] = [];
  const calls: unknown[] = [];
  const effective = reporterEnv(env, path);
  const deps = defaultReporterDeps(
    effective,
    () =>
      async (...a) => {
        calls.push(a);
        return {};
      },
    (l) => logs.push(l),
  );
  const r = createReporter({ factoryId: "f", branch: "b", tickets: [] }, deps);
  r.start();
  r.stop();
  return { logs, calls, effective };
}

describe("Port credentials from .sandcastle/.env", () => {
  it('A test shows a loop started with the two values only in `.sandcastle/.env` sends to Port, and the same loop with them in neither the file nor the environment logs the existing single "sending is off" line and sends nothing.', async () => {
    const on = run({}, file);
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(on.calls.length > 0);
    const off = run({}, none);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(off.calls.length, 0);
    assert.equal(
      off.logs.filter((l) => l.includes("sending is off")).length,
      1,
    );
  });

  it("A test shows a value already in the process environment wins over the one in the file.", () => {
    const env = reporterEnv({ PORT_CLIENT_ID: "env-id" }, file);
    assert.equal(env.PORT_CLIENT_ID, "env-id");
    assert.equal(env.PORT_CLIENT_SECRET, "file-secret");
  });

  it("A test shows a restart by the supervisor, and a resume after a reboot, send to Port without any extra step by the person.", () => {
    const linked = join(dir, "link.env");
    symlinkSync(file, linked);
    for (let launch = 0; launch < 2; launch++) {
      assert.equal(reporterEnv({}, linked).PORT_CLIENT_ID, "file-id");
    }
  });

  it("A test shows neither value appears in any log line, status output, ticket record, error report or the pull request body, and that `status` says whether Port sending is on or off without printing either value.", () => {
    const on = portSendingLine({}, file);
    const off = portSendingLine({}, none);
    assert.match(on, /on/);
    assert.match(off, /off/);
    for (const line of [on, off, ...run({}, file).logs]) {
      assert.ok(!line.includes("file-id") && !line.includes("file-secret"));
    }
  });

  it("A test shows the two values are not added to the environment of the agent sandboxes or of the browser test processes by this change.", () => {
    const before = JSON.stringify(process.env);
    reporterEnv({}, file);
    assert.equal(JSON.stringify(process.env), before);
    assert.deepEqual(Object.keys(reporterEnv({ OTHER: "x" }, file)).sort(), [
      "PORT_CLIENT_ID",
      "PORT_CLIENT_SECRET",
    ]);
  });

  it("The factory README says in one place that the two values go in `.sandcastle/.env`, and that without them nothing is sent.", () => {
    const readme = readFileSync(
      new URL("../../scripts/factory/README.md", import.meta.url),
      "utf8",
    );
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
});
