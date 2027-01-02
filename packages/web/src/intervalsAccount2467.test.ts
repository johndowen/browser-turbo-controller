import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sync = await import("./settingsSync.js").catch(() => undefined);
const form = await import("./IntervalsForm.js").catch(() => undefined);
const cal = await import("./IntervalsCalendar.js").catch(() => undefined);

const details = { athleteId: "i100", apiKey: "k-test" };

describe("2467-S1 putIntervalsConnection", () => {
  it("2467-S1 puts the details once and maps answers", async () => {
    expect(typeof sync?.putIntervalsConnection).toBe("function");
    const calls: unknown[][] = [];
    const ok: typeof fetch = async (...a) => {
      calls.push(a);
      return Response.json({ ok: true });
    };
    expect(await sync?.putIntervalsConnection?.(ok, "t1", details, 1000)).toBe(
      null,
    );
    expect(calls).toEqual([
      [
        "/api/records-settings",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer t1",
          },
          body: '{"key":"intervals","value":{"athleteId":"i100","apiKey":"k-test"},"at":1000}',
        },
      ],
    ]);
    const answer =
      (r: Response): typeof fetch =>
      async () =>
        r;
    expect(
      await sync?.putIntervalsConnection?.(
        answer(
          Response.json(
            { error: "Connections are not set up." },
            { status: 503 },
          ),
        ),
        "t1",
        details,
        1000,
      ),
    ).toBe("Could not save the connection.");
    expect(
      await sync?.putIntervalsConnection?.(
        answer(Response.json({ error: "Bad Setting." }, { status: 400 })),
        "t1",
        details,
        1000,
      ),
    ).toBe("Bad Setting.");
    const boom: typeof fetch = async () => {
      throw new Error("x");
    };
    expect(
      await sync?.putIntervalsConnection?.(boom, "t1", details, 1000),
    ).toBe("Could not save the connection.");
    const before = calls.length;
    expect(await sync?.putIntervalsConnection?.(ok, null, details, 1000)).toBe(
      "Sign in required.",
    );
    expect(calls.length).toBe(before);
  });
});

describe("2467-S2 saveIntervalsDetails", () => {
  it("2467-S2 saves on the device then the account", async () => {
    expect(typeof form?.saveIntervalsDetails).toBe("function");
    const rec: string[] = [];
    const device = async () => {
      rec.push("device");
      return { ok: true } as const;
    };
    const account = (a: string | null) => async () => {
      rec.push("account");
      return a;
    };
    const saved = { text: "Saved.", failed: false, retry: false };
    expect(await form?.saveIntervalsDetails?.(device, account(null))).toEqual(
      saved,
    );
    expect(rec).toEqual(["device", "account"]);
    await form?.saveIntervalsDetails?.(device, account(null));
    expect(rec).toEqual(["device", "account", "device", "account"]);
    expect(
      await form?.saveIntervalsDetails?.(
        device,
        account("Could not save the connection."),
      ),
    ).toEqual({
      text: "Not saved to your account. Could not save the connection.",
      failed: true,
      retry: true,
    });
    rec.length = 0;
    const bad = async () => {
      rec.push("device");
      return {
        ok: false,
        message: "Enter both the athlete ID and the API key",
      } as const;
    };
    expect(await form?.saveIntervalsDetails?.(bad, account(null))).toEqual({
      text: "Enter both the athlete ID and the API key",
      failed: true,
      retry: false,
    });
    expect(rec).toEqual(["device"]);
    rec.length = 0;
    expect(await form?.saveIntervalsDetails?.(device, null)).toEqual(saved);
    expect(rec).toEqual(["device"]);
  });
});

describe("2467-S3 turnIntervalsCalendar connect", () => {
  it("2467-S3 connects before saving and stays off on refusal", async () => {
    expect(typeof cal?.turnIntervalsCalendar).toBe("function");
    const rec: unknown[] = [];
    const save = async (on: boolean) => {
      rec.push(["save", on]);
    };
    const send = async () => {
      rec.push(["send"]);
      return { text: "Sent 12 planned days.", failed: false };
    };
    const connect = (a: string | null) => async () => {
      rec.push(["connect"]);
      return a;
    };
    expect(
      await cal?.turnIntervalsCalendar?.(
        true,
        save,
        send,
        undefined,
        connect(null),
      ),
    ).toEqual({
      on: true,
      result: { text: "Sent 12 planned days.", failed: false },
    });
    expect(rec).toEqual([["connect"], ["save", true], ["send"]]);
    rec.length = 0;
    expect(
      await cal?.turnIntervalsCalendar?.(
        true,
        save,
        send,
        undefined,
        connect("Could not save the connection."),
      ),
    ).toEqual({
      on: false,
      result: {
        text: "Still off. Could not save the connection.",
        failed: true,
      },
    });
    expect(rec).toEqual([["connect"]]);
    rec.length = 0;
    await cal?.turnIntervalsCalendar?.(
      false,
      save,
      send,
      undefined,
      connect(null),
    );
    expect(rec).toEqual([["save", false]]);
  });
});

describe("2467-S4 the screen passes them", () => {
  it("2467-S4 SettingsScreen and IntervalsForm use the new pieces", () => {
    const screen = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    const formSrc = readFileSync(
      new URL("./IntervalsForm.tsx", import.meta.url),
      "utf8",
    );
    const a = screen.indexOf("<IntervalsForm");
    const b = screen.indexOf("<IntervalsCalendarSwitch");
    const c = screen.indexOf("<SpotifyConnection");
    expect(screen.slice(a, b)).toContain("toAccount=");
    expect(screen.slice(b, c)).toContain("connect=");
    expect(screen).toContain("putIntervalsConnection(");
    expect(screen).toContain("library.intervalsCredentials");
    expect(formSrc).toContain("saveIntervalsDetails(");
    expect(formSrc).toContain("Try again");
  });
});
