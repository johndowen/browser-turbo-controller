import { expect, it } from "vitest";
import { httpRecordsClient } from "./ridesSync.js";

const ride = {
  id: "A",
  startedAt: 1,
  durationSeconds: 1,
  load: null,
  source: "recorded" as const,
  name: "A",
  lines: ["{}"],
};

it("787-S3 a refusal with no readable reason gets the general reason", async () => {
  for (const [status, body] of [
    [400, ""],
    [422, "<html>"],
    [400, JSON.stringify({ error: 5 })],
  ] as const) {
    const c = httpRecordsClient(
      "t",
      async () => new Response(body, { status }),
    );
    expect(await c.upload(ride)).toEqual({
      refused: "The server would not accept this Ride.",
    });
  }
  const c = httpRecordsClient(
    "t",
    async () =>
      new Response(JSON.stringify({ error: "That time is in the future." }), {
        status: 422,
      }),
  );
  expect(await c.upload(ride)).toEqual({
    refused: "That time is in the future.",
  });
});
