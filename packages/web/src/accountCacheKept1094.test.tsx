import { describe, expect, it } from "vitest";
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

describe("2404-S3 the list range reaches as far ahead as back", () => {
  it("2404-S3 calendarListRange ends 36500 days after today", async () => {
    const { vi } = await import("vitest");
    const { calendarListRange } = await import("./calendarRange");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 2, 12));
    try {
      expect(calendarListRange()).toEqual(["1926-11-27", "2126-10-09"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
