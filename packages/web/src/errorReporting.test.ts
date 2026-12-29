import * as Sentry from "@sentry/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  crashReportsEnabled,
  initErrorReporting,
  MAX_REPORTS_PER_SESSION,
  NO_IP,
  reportCrash,
  resetReportCount,
  scrubEvent,
  scrubText,
  setCrashReportsEnabled,
  urlToPath,
} from "./errorReporting.js";

vi.mock("@sentry/browser", async (orig) => {
  const real = await orig<typeof import("@sentry/browser")>();
  return {
    ...real,
    init: vi.fn(),
    captureException: vi.fn(),
    globalHandlersIntegration: vi.fn((o) => ({ name: "GlobalHandlers", o })),
    dedupeIntegration: vi.fn(() => ({ name: "Dedupe" })),
  };
});

const TOKEN = `BQDx9f3kLmN2pQrStUvWxYz${"0123456789abcdefGHIJ"}`;

describe("scrubbing", () => {
  it("reduces a URL to its path", () => {
    expect(urlToPath("https://x.app/ride/1?code=abc#state=zz")).toBe("/ride/1");
  });
  it("removes tokens, URL queries and fragments from text", () => {
    const out = scrubText(
      `failed ${TOKEN} at https://x.app/cb?code=secret123#frag Bearer abc.def token=hunter2 AA:BB:CC:DD:EE:FF`,
    );
    expect(out).not.toMatch(/BQDx|secret123|frag|abc\.def|hunter2|AA:BB/);
    expect(out).toContain("/cb");
  });
  it("keeps only safe fields of an event", () => {
    const event = scrubEvent({
      type: undefined,
      release: "sha1",
      message: `boom ${TOKEN}`,
      user: { id: "rider", username: "Ann" },
      extra: { heartRate: 150, power: 250 },
      contexts: { ride: { watts: 250 } },
      tags: { device: "Wahoo KICKR" },
      breadcrumbs: [{ message: "Bluetooth: KICKR 1234" }],
      request: {
        url: "https://x.app/a?code=1#t",
        headers: { Cookie: "x" },
        query_string: "code=1",
      },
      exception: {
        values: [
          {
            type: "Error",
            value: `bad https://x.app/b?token=${TOKEN}`,
            stacktrace: {
              frames: [
                { filename: "https://x.app/assets/a.js?v=1", lineno: 1 },
              ],
            },
          },
        ],
      },
    });
    const json = JSON.stringify(event);
    expect(json).not.toMatch(
      /Ann|rider|heartRate|watts|KICKR|code=|#t|Cookie|BQDx|v=1/,
    );
    expect(event.release).toBe("sha1");
    expect(event.request).toEqual({ url: "/a" });
  });
  it("carries no IP address, location or user identity", () => {
    const event = scrubEvent({
      type: undefined,
      message: "boom",
      user: {
        id: "r",
        ip_address: "203.0.113.9",
        geo: { city: "Leeds", country_code: "GB" },
      },
      contexts: { geo: { city: "Leeds" } },
    });
    expect(event.user).toEqual({ ip_address: NO_IP });
    expect(JSON.stringify(event)).not.toMatch(/203\.0\.113|Leeds|GB|"id"|geo/);
  });
});

describe("reporting", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does nothing without a Sentry address", () => {
    initErrorReporting({ dsn: undefined, release: "sha" });
    reportCrash(new Error("x"));
    expect(Sentry.init).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("starts with release, global handlers, and tracing/replay off", () => {
    initErrorReporting({
      dsn: "https://k@o.ingest.sentry.io/1",
      release: "abc",
    });
    const opts = vi.mocked(Sentry.init).mock.calls[0]?.[0];
    expect(opts?.release).toBe("abc");
    expect(opts?.tracesSampleRate).toBe(0);
    expect(opts?.replaysSessionSampleRate).toBe(0);
    expect(opts?.sampleRate ?? 1).toBe(1);
    expect(Sentry.globalHandlersIntegration).toHaveBeenCalledWith({
      onerror: true,
      onunhandledrejection: true,
    });
  });

  const DSN = "https://k@o.ingest.sentry.io/1";
  const evOf = (value: string): Sentry.ErrorEvent => ({
    type: undefined,
    exception: { values: [{ type: "Error", value }] },
  });
  const start = () => {
    initErrorReporting({ dsn: DSN, release: "abc" });
    const beforeSend = vi.mocked(Sentry.init).mock.calls[0]?.[0]?.beforeSend;
    resetReportCount();
    return beforeSend;
  };

  it("1607-S1 sends each problem once", () => {
    const beforeSend = start();
    const ev = evOf("handshake failed");
    const r = [1, 2, 3].map(() => beforeSend?.(ev, {}));
    expect(r[0]).toMatchObject({
      exception: { values: [{ value: "handshake failed" }] },
    });
    expect(r[1]).toBeNull();
    expect(r[2]).toBeNull();
  });

  it("1607-S2 caps reports at 10 a session", () => {
    const beforeSend = start();
    const results = Array.from({ length: 15 }, (_, i) =>
      beforeSend?.(evOf(`e${i}`), {}),
    );
    expect(results.map((r) => r !== null)).toEqual(
      Array.from({ length: 15 }, (_, i) => i < 10),
    );
    expect(MAX_REPORTS_PER_SESSION).toBe(10);
  });

  it("1607-S3 a reset lets a problem be sent again", () => {
    const beforeSend = start();
    const ev = evOf("handshake failed");
    beforeSend?.(ev, {});
    expect(beforeSend?.(ev, {})).toBeNull();
    resetReportCount();
    const again = beforeSend?.(ev, {});
    expect(again).toMatchObject({
      exception: { values: [{ value: "handshake failed" }] },
    });
  });

  it("uses duplicate suppression", () => {
    initErrorReporting({
      dsn: "https://k@o.ingest.sentry.io/1",
      release: "abc",
    });
    expect(Sentry.dedupeIntegration).toHaveBeenCalled();
  });

  it("sends crash screen errors, and never throws when Sentry fails", () => {
    initErrorReporting({
      dsn: "https://k@o.ingest.sentry.io/1",
      release: "abc",
    });
    const err = new Error("crash");
    reportCrash(err);
    expect(Sentry.captureException).toHaveBeenCalledWith(err);
    vi.mocked(Sentry.captureException).mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    expect(() => reportCrash(err)).not.toThrow();
  });

  it("stops sending at once when crash reports are switched off", () => {
    initErrorReporting({
      dsn: "https://k@o.ingest.sentry.io/1",
      release: "abc",
    });
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    expect(crashReportsEnabled()).toBe(true);
    setCrashReportsEnabled(false);
    vi.mocked(Sentry.captureException).mockClear();
    reportCrash(new Error("after off"));
    expect(Sentry.captureException).not.toHaveBeenCalled();
    setCrashReportsEnabled(true);
    reportCrash(new Error("after on"));
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

const routeLine = JSON.stringify({
  type: "outdoor-route",
  ts: 1700000000000,
  points: [
    [1700000000000, 51.5, -0.1],
    [1700000001000, 51.50001, -0.10002],
    [1700000002000, 51.50002, -0.10004],
  ],
});

it("2194-S3 a route line in an error message is not reported", () => {
  const message = `Bad line ${routeLine}`;
  const event: Sentry.ErrorEvent = {
    type: undefined,
    message,
    exception: { values: [{ type: "Error", value: message }] },
  };
  const report = scrubEvent(event);
  const text = JSON.stringify(report);
  expect(text).not.toContain("51.5");
  expect(text).not.toContain("0.1");
  expect(report.message?.startsWith("Bad line")).toBe(true);
});
