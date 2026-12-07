import { expect, it } from "vitest";
import { fetchCalendarRange } from "./calendarRange.js";

it("1094-S4 the Calendar range module still reads the account's answer", async () => {
  const got = await fetchCalendarRange(
    async () => new Response(JSON.stringify({ rides: [], plans: [] })),
    "t",
    "2026-11-30",
    "2026-12-13",
    0,
  );
  expect(got.rides).toEqual([]);
});
