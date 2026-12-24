import { afterEach, describe, expect, it, vi } from "vitest";
import { type IntervalsGet, intervalsIcuActivitySource } from "./index.js";

const CREDS = { athleteId: "i42", apiKey: "secret" };
const RANGE = { from: "2026-11-01", to: "2026-11-07" };

function fakeGet(
  status: number,
  body: unknown = [],
  bytes = new Uint8Array([1, 2, 3]),
) {
  const requests: { url: string; apiKey: string }[] = [];
  const get: IntervalsGet = async (r) => {
    requests.push(r);
    return { status, json: async () => body, bytes: async () => bytes };
  };
  return { get, requests };
}

describe("intervals.icu list", () => {
  it("asks for the date range and maps activities", async () => {
    const { get, requests } = fakeGet(200, [
      { id: "i1", name: "Morning", start_date: "2026-11-01T08:00:00Z" },
      { id: 2, start_date_local: "2026-11-02T09:00:00Z" },
      { name: "no id", start_date: "2026-11-03T09:00:00Z" },
    ]);
    const result = await intervalsIcuActivitySource(get).list(RANGE, CREDS);
    expect(requests).toEqual([
      {
        url: "https://intervals.icu/api/v1/athlete/i42/activities?oldest=2026-11-01&newest=2026-11-07",
        apiKey: "secret",
      },
    ]);
    expect(result).toEqual({
      ok: true,
      value: [
        { id: "i1", name: "Morning", startedAt: Date.UTC(2026, 10, 1, 8) },
        { id: "2", name: "2", startedAt: Date.UTC(2026, 10, 2, 9) },
      ],
      unreadable: 1,
    });
  });

  it.each([
    [401, "authentication"],
    [403, "authentication"],
    [429, "rate-limit"],
    [500, "network"],
  ])("maps HTTP %i to %s", async (status, reason) => {
    const result = await intervalsIcuActivitySource(fakeGet(status).get).list(
      RANGE,
      CREDS,
    );
    expect(result).toMatchObject({ ok: false, reason });
  });

  it("maps a failed request and an unexpected answer to network", async () => {
    const down = intervalsIcuActivitySource(async () => {
      throw new Error("offline");
    });
    expect(await down.list(RANGE, CREDS)).toMatchObject({
      ok: false,
      reason: "network",
    });
    expect(
      await intervalsIcuActivitySource(fakeGet(200, { nope: 1 }).get).list(
        RANGE,
        CREDS,
      ),
    ).toMatchObject({ ok: false, reason: "network" });
  });
});

describe("1934-S1 sync ending today", () => {
  afterEach(() => vi.useRealTimers());
  it("1934-S1 asks up to the end of today", async () => {
    const { get, requests } = fakeGet(200, []);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
    const day = "2026-12-24";
    await intervalsIcuActivitySource(get).list({ from: day, to: day }, CREDS);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(
      `https://intervals.icu/api/v1/athlete/i42/activities?oldest=${day}&newest=${day}T23%3A59%3A59`,
    );
  });
});

describe("intervals.icu download", () => {
  const activity = { id: "i1", name: "Morning", startedAt: 0 };

  it("returns the original file bytes", async () => {
    const { get, requests } = fakeGet(200, null, new Uint8Array([9, 8]));
    const result = await intervalsIcuActivitySource(get).download(
      activity,
      CREDS,
    );
    expect(requests[0]?.url).toBe(
      "https://intervals.icu/api/v1/activity/i1/file",
    );
    expect(result).toEqual({ ok: true, value: new Uint8Array([9, 8]) });
  });

  it.each([
    [404, "no-file"],
    [422, "no-file"],
    [401, "authentication"],
    [429, "rate-limit"],
    [503, "network"],
  ])("maps HTTP %i to %s", async (status, reason) => {
    expect(
      await intervalsIcuActivitySource(fakeGet(status).get).download(
        activity,
        CREDS,
      ),
    ).toMatchObject({ ok: false, reason });
  });

  it("maps a failed request to network", async () => {
    const down = intervalsIcuActivitySource(async () => {
      throw new Error("offline");
    });
    expect(await down.download(activity, CREDS)).toMatchObject({
      ok: false,
      reason: "network",
    });
  });
});

describe("1935-S1 unreadable activities", () => {
  it("1935-S1 list counts the activities it could not read", async () => {
    const { get } = fakeGet(200, [
      { id: "i1", name: "Morning", start_date: "2026-12-24T08:00:00Z" },
      {},
    ]);
    const result = await intervalsIcuActivitySource(get).list(
      { from: "2026-12-24", to: "2026-12-24" },
      CREDS,
    );
    expect(result).toEqual({
      ok: true,
      value: [
        { id: "i1", name: "Morning", startedAt: Date.UTC(2026, 11, 24, 8) },
      ],
      unreadable: 1,
    });
  });
});
