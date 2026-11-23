import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  appendFactoryLog,
  newestProgressAgeSeconds,
  readFactoryLog,
} from "./factorylog.mjs";
import { logs } from "./logs.mjs";

const tmp = () => join(mkdtempSync(join(tmpdir(), "flog-")), "f.log");

describe("factory logs verb", () => {
  it("prints the log and follows new lines", async () => {
    const file = tmp();
    process.env.FACTORY_LOG = file;
    appendFactoryLog({ type: "start", step: "implementer", ticket: "1" }, file);
    const out = [];
    const listeners = process.listeners("SIGINT");
    const run = logs({ args: ["--follow"], out: (l) => out.push(l) });
    await new Promise((r) => setTimeout(r, 300));
    appendFactoryLog(
      {
        type: "progress",
        kind: "end",
        step: "implementer",
        ticket: "1",
        text: "ok",
      },
      file,
    );
    await new Promise((r) => setTimeout(r, 700));
    process.emit("SIGINT");
    await run;
    for (const l of process.listeners("SIGINT")) {
      if (!listeners.includes(l)) process.off("SIGINT", l);
    }
    assert.equal(out.length, 2);
    assert.match(out[0], / start implementer #1/);
    assert.match(out[1], / progress implementer #1 end ok/);
    delete process.env.FACTORY_LOG;
  });
});

describe("status progress age", () => {
  it("reports the age of the newest progress line only", () => {
    const file = tmp();
    const t = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s));
    appendFactoryLog(
      { type: "progress", kind: "commit", step: "a", ticket: "1", time: t(0) },
      file,
    );
    appendFactoryLog(
      { type: "progress", kind: "test", step: "a", ticket: "1", time: t(10) },
      file,
    );
    appendFactoryLog(
      { type: "output", step: "a", ticket: "1", time: t(20) },
      file,
    );
    assert.equal(newestProgressAgeSeconds(readFactoryLog(file), t(40)), 30);
    assert.equal(newestProgressAgeSeconds("", t(40)), undefined);
  });
});
