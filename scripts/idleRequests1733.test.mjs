import assert from "node:assert/strict";
import test from "node:test";

const idle = await import("../e2e/idleRequests.ts").catch(() => undefined);

test("1733-S1 apiRequestCounts counts API paths and repeatedRequests names repeats", () => {
  const base = "http://127.0.0.1:4174";
  const counts = idle?.apiRequestCounts([
    `${base}/api/fitness`,
    `${base}/api/records-rides?bests=1`,
    `${base}/api/records-rides?bests=1`,
    `${base}/assets/app.js`,
    `${base}/api/records-plans`,
  ]);
  assert.deepEqual(counts, {
    "/api/fitness": 1,
    "/api/records-rides?bests=1": 2,
    "/api/records-plans": 1,
  });
  assert.deepEqual(idle?.repeatedRequests(counts ?? {}), [
    "/api/records-rides?bests=1 asked 2 times",
  ]);
  assert.deepEqual(idle?.repeatedRequests({ "/api/fitness": 1 }), []);
});
