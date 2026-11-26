import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { failureSummary, streamRun } from "./stream-run.mjs";

const printer = (count, gapMs, exit = 0) =>
  `node -e "let i=0;const t=setInterval(()=>{console.log('line '+(++i));if(i===${count}){clearInterval(t);process.exit(${exit})}},${gapMs})"`;

describe("streaming a long command", () => {
  it("each line reaches the log while the command is still running", async () => {
    const seen = [];
    const startedAt = Date.now();
    await streamRun(printer(5, 60), {
      onLine: (line) => seen.push({ line, at: Date.now() - startedAt }),
    });
    assert.equal(seen.length, 5);
    assert.ok(seen[0].at < seen[4].at - 100);
  });

  it("a command printing for longer than the idle limit is never silent for that long", async () => {
    const idleLimitMs = 200;
    const stamps = [Date.now()];
    await streamRun(printer(12, 50), { onLine: () => stamps.push(Date.now()) });
    const gaps = stamps.slice(1).map((t, i) => t - (stamps[i] ?? t));
    assert.ok(stamps.at(-1) - stamps[0] > idleLimitMs);
    assert.ok(Math.max(...gaps) < idleLimitMs);
  });

  it("the last lines of a failing run are kept and easy to find", async () => {
    const result = await streamRun(printer(100, 0, 3), { tailLines: 5 });
    assert.equal(result.status, 3);
    assert.deepEqual(result.tail, [
      "line 96",
      "line 97",
      "line 98",
      "line 99",
      "line 100",
    ]);
    const text = failureSummary("cmd", result);
    assert.match(text, /FAILED \(exit 3\): cmd/);
    assert.match(text, /line 100/);
  });
});
