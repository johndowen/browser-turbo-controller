import { expect, it } from "vitest";
import { httpRecordsClient } from "./ridesSync.js";

it("1289-S4 the records client passes the missing mark to core", async () => {
  const info = {
    id: "R",
    startedAt: 1,
    durationSeconds: 1,
    load: null,
    source: "recorded",
    name: "R",
    version: 1,
    fileMissing: true,
  };
  const fetcher: typeof fetch = async () =>
    new Response(JSON.stringify({ rides: [info], deleted: [], cursor: 3 }));
  const c = httpRecordsClient("t", fetcher);
  expect((await c.list())[0]?.fileMissing).toBe(true);
  expect((await c.changes?.(null))?.rides[0]?.fileMissing).toBe(true);
  expect((await c.changes?.(3))?.rides[0]?.fileMissing).toBe(true);
});
