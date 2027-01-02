import { readFileSync } from "node:fs";
import { SECRET_SETTINGS, SYNCED_SETTINGS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACCOUNT_SETTINGS } from "./accountSettings.js";
import type { AccountRider } from "./RiderForm.js";

const mod = await import("./IntervalsCalendar.js").catch(() => undefined);

describe("2450-S1 the key is an account setting", () => {
  it("2450-S1 lists, reads and saves", async () => {
    expect(SYNCED_SETTINGS.some((s) => s === "intervalsCalendar")).toBe(true);
    expect(ACCOUNT_SETTINGS.some((s) => s === "intervalsCalendar")).toBe(true);
    expect(SECRET_SETTINGS.some((s) => String(s) === "intervalsCalendar")).toBe(
      false,
    );
    expect(mod?.intervalsCalendarOn?.({ intervalsCalendar: true })).toBe(true);
    expect(mod?.intervalsCalendarOn?.({})).toBe(false);
    expect(mod?.intervalsCalendarOn?.({ intervalsCalendar: "true" })).toBe(
      false,
    );
    expect(mod?.intervalsCalendarOn?.(undefined)).toBe(false);
    expect(typeof mod?.intervalsCalendarSave).toBe("function");
    expect(mod?.intervalsCalendarSave?.(undefined)).toBeUndefined();
    expect(
      mod?.intervalsCalendarSave?.({ values: {}, saveNote: null }),
    ).toBeUndefined();
    const calls: unknown[] = [];
    const account: AccountRider = {
      values: {},
      saveNote: null,
      onSaveAsync: async (k: string, v: unknown) => {
        calls.push([k, v]);
      },
    };
    await mod?.intervalsCalendarSave?.(account)?.(true);
    await mod?.intervalsCalendarSave?.(account)?.(false);
    expect(calls).toEqual([
      ["intervalsCalendar", true],
      ["intervalsCalendar", false],
    ]);
  });
});

describe("2450-S2 sendPlannedDays", () => {
  it("2450-S2 sends once and words each answer", async () => {
    expect(typeof mod?.sendPlannedDays).toBe("function");
    const calls: unknown[][] = [];
    const make = (answer: () => Response): typeof fetch =>
      Object.assign(
        async (...a: unknown[]) => {
          calls.push(a);
          return answer();
        },
        { preconnect: () => {} },
      );
    expect(
      await mod?.sendPlannedDays?.(
        make(() => Response.json({ sent: 12 })),
        "t1",
        -60,
      ),
    ).toEqual({ text: "Sent 12 planned days.", failed: false });
    expect(calls).toEqual([
      [
        "/api/intervals-calendar?tz=-60",
        { method: "POST", headers: { Authorization: "Bearer t1" } },
      ],
    ]);
    const run = (r: () => Response) => mod?.sendPlannedDays?.(make(r), "t1", 0);
    expect(await run(() => Response.json({ sent: 1 }))).toEqual({
      text: "Sent 1 planned day.",
      failed: false,
    });
    expect(await run(() => Response.json({ sent: 0 }))).toEqual({
      text: "No planned days from today onwards.",
      failed: false,
    });
    expect(
      await run(() =>
        Response.json(
          { error: "intervals.icu answered HTTP 401." },
          { status: 502 },
        ),
      ),
    ).toEqual({
      text: "Not sent. intervals.icu answered HTTP 401.",
      failed: true,
    });
    expect(await run(() => new Response("oops", { status: 500 }))).toEqual({
      text: "Not sent. btc answered HTTP 500.",
      failed: true,
    });
    const thrower: typeof fetch = Object.assign(
      async () => {
        throw new Error("offline");
      },
      { preconnect: () => {} },
    );
    expect(await mod?.sendPlannedDays?.(thrower, "t1", 0)).toEqual({
      text: "Not sent. btc could not be reached.",
      failed: true,
    });
    calls.length = 0;
    expect(
      await mod?.sendPlannedDays?.(
        make(() => Response.json({ sent: 1 })),
        null,
        0,
      ),
    ).toEqual({ text: "Not sent. Sign in required.", failed: true });
    expect(calls).toEqual([]);
  });
});

describe("2450-S3 turnIntervalsCalendar", () => {
  it("2450-S3 saves first, sends only when turned on", async () => {
    expect(typeof mod?.turnIntervalsCalendar).toBe("function");
    const rec: unknown[] = [];
    const save = async (on: boolean) => {
      rec.push(["save", on]);
    };
    const ok = { text: "Sent 12 planned days.", failed: false };
    const send = async () => {
      rec.push(["send"]);
      return ok;
    };
    expect(await mod?.turnIntervalsCalendar?.(true, save, send)).toEqual({
      on: true,
      result: ok,
    });
    expect(rec).toEqual([["save", true], ["send"]]);
    rec.length = 0;
    expect(await mod?.turnIntervalsCalendar?.(false, save, send)).toEqual({
      on: false,
      result: null,
    });
    expect(rec).toEqual([["save", false]]);
    const bad = {
      text: "Not sent. intervals.icu could not be reached.",
      failed: true,
    };
    expect(
      await mod?.turnIntervalsCalendar?.(true, save, async () => bad),
    ).toEqual({ on: true, result: bad });
    rec.length = 0;
    const reject = async () => {
      throw new Error("Needs a connection to save");
    };
    expect(await mod?.turnIntervalsCalendar?.(true, reject, send)).toEqual({
      on: false,
      result: { text: "Needs a connection to save", failed: true },
    });
    expect(rec).toEqual([]);
  });
});

describe("2450-S4 the switch", () => {
  const render = (connected: boolean, on: boolean) =>
    mod?.IntervalsCalendarSwitch
      ? renderToStaticMarkup(
          <mod.IntervalsCalendarSwitch
            connected={connected}
            on={on}
            onSave={async () => {}}
            send={async () => ({ text: "x", failed: false })}
          />,
        )
      : "";
  it("2450-S4 off and disabled, then on; placed after the form", () => {
    const off = render(false, false);
    expect(off.match(/<input/g)?.length).toBe(1);
    expect(off).toContain('type="checkbox"');
    expect(off).toContain('role="switch"');
    expect(off).toContain('aria-checked="false"');
    expect(off).toContain('disabled=""');
    expect(off).not.toMatch(/\schecked=/);
    expect(off).toMatch(
      /<label[^>]*>\s*<input[^>]*>\s*Send planned Workouts to intervals\.icu\s*<\/label>/,
    );
    expect(off).toContain(
      '<p class="muted">Use the same FTP in btc, intervals.icu and Zwift.</p>',
    );
    expect(off).toContain(
      '<p class="muted">Save your intervals.icu details above to turn this on.</p>',
    );
    expect(off).not.toMatch(/remov/i);
    const on = render(true, true);
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('checked=""');
    expect(on).not.toContain("disabled");
    expect(on).not.toContain("Save your intervals.icu details");
    expect(on).not.toMatch(/remov/i);
    const screen = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    const a = screen.indexOf("<IntervalsForm");
    const b = screen.indexOf("<IntervalsCalendarSwitch");
    const c = screen.indexOf("<SpotifyConnection");
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    const css = readFileSync(new URL("./forms.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.settings__switch\s*\{[^}]*min-height:\s*44px/);
  });
});

describe("2455-S3 counting and removing sent days", () => {
  const rec = (answer: () => Response) => {
    const calls: unknown[][] = [];
    const f: typeof fetch = async (url, init) => {
      calls.push([url, init]);
      return answer();
    };
    return { f, calls };
  };
  it("2455-S3 counts", async () => {
    const { f, calls } = rec(() => Response.json({ upcoming: 12 }));
    expect(await mod?.countSentDays?.(f, "t1", -60)).toBe(12);
    expect(calls).toEqual([
      [
        "/api/intervals-calendar?tz=-60",
        { method: "GET", headers: { Authorization: "Bearer t1" } },
      ],
    ]);
    const bad = rec(() => new Response("oops", { status: 500 }));
    expect(await mod?.countSentDays?.(bad.f, "t1", 0)).toBeNull();
    const thrown: typeof fetch = async () => {
      throw new Error("offline");
    };
    expect(await mod?.countSentDays?.(thrown, "t1", 0)).toBeNull();
    expect(await mod?.countSentDays?.(f, null, 0)).toBeNull();
    expect(calls.length).toBe(1);
  });
  it("2455-S3 asks and removes", async () => {
    expect(mod?.intervalsOffQuestion?.(12)).toBe(
      "Remove the 12 upcoming planned Workouts btc put on intervals.icu? Past ones stay.",
    );
    expect(mod?.intervalsOffQuestion?.(1)).toBe(
      "Remove the upcoming planned Workout btc put on intervals.icu? Past ones stay.",
    );
    const a = rec(() => Response.json({ removed: 12 }));
    expect(await mod?.removeSentDays?.(a.f, "t1", -60)).toEqual({
      text: "Removed 12 planned Workouts from intervals.icu.",
      failed: false,
    });
    expect(a.calls).toEqual([
      [
        "/api/intervals-calendar?tz=-60",
        { method: "DELETE", headers: { Authorization: "Bearer t1" } },
      ],
    ]);
    const one = rec(() => Response.json({ removed: 1 }));
    expect(await mod?.removeSentDays?.(one.f, "t1", 0)).toEqual({
      text: "Removed 1 planned Workout from intervals.icu.",
      failed: false,
    });
    const e = rec(() =>
      Response.json(
        { error: "intervals.icu answered HTTP 500." },
        { status: 502 },
      ),
    );
    expect(await mod?.removeSentDays?.(e.f, "t1", 0)).toEqual({
      text: "Not removed. intervals.icu answered HTTP 500.",
      failed: true,
    });
    const o = rec(() => new Response("oops", { status: 500 }));
    expect(await mod?.removeSentDays?.(o.f, "t1", 0)).toEqual({
      text: "Not removed. btc answered HTTP 500.",
      failed: true,
    });
    const t: typeof fetch = async () => {
      throw new Error("x");
    };
    expect(await mod?.removeSentDays?.(t, "t1", 0)).toEqual({
      text: "Not removed. btc could not be reached.",
      failed: true,
    });
  });
});

describe("2455-S4 turning off asks first", () => {
  const run = async (count: number | null, ask: boolean, saveFails = false) => {
    const rec: unknown[][] = [];
    const removed = {
      text: "Removed 12 planned Workouts from intervals.icu.",
      failed: false,
    };
    const out = await mod?.turnIntervalsCalendar?.(
      false,
      async (on: boolean) => {
        if (saveFails) throw new Error("Needs a connection to save");
        rec.push(["save", on]);
      },
      async () => {
        rec.push(["send"]);
        return removed;
      },
      {
        count: async () => {
          rec.push(["count"]);
          return count;
        },
        ask: async (n: number) => {
          rec.push(["ask", n]);
          return ask;
        },
        remove: async () => {
          rec.push(["remove"]);
          return removed;
        },
      },
    );
    return { out, rec };
  };
  it("2455-S4 cancel, confirm, none, offline, save fails", async () => {
    expect(await run(12, false)).toEqual({
      out: { on: true, result: null },
      rec: [["count"], ["ask", 12]],
    });
    expect(await run(12, true)).toEqual({
      out: {
        on: false,
        result: {
          text: "Removed 12 planned Workouts from intervals.icu.",
          failed: false,
        },
      },
      rec: [["count"], ["ask", 12], ["save", false], ["remove"]],
    });
    expect(await run(0, true)).toEqual({
      out: { on: false, result: null },
      rec: [["count"], ["save", false]],
    });
    expect(await run(null, true)).toEqual({
      out: {
        on: true,
        result: {
          text: "Still on. btc could not be reached. Try again.",
          failed: true,
        },
      },
      rec: [["count"]],
    });
    expect(await run(12, true, true)).toEqual({
      out: {
        on: true,
        result: { text: "Needs a connection to save", failed: true },
      },
      rec: [["count"], ["ask", 12]],
    });
  });
  it("2455-S4 Settings wires the steps", () => {
    const src = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    const part = src.slice(
      src.indexOf("<IntervalsCalendarSwitch"),
      src.indexOf("<SpotifyConnection"),
    );
    for (const t of [
      "off={{",
      "askConfirm(intervalsOffQuestion(n)",
      "countSentDays(",
      "removeSentDays(",
    ])
      expect(part).toContain(t);
  });
});
