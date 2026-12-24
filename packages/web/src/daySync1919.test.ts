import {
  type DateRange,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type SyncResult,
  type Thresholds,
} from "@turbo/core";
import { describe, expect, it } from "vitest";

import { registerSyncRun, syncRidesNow } from "./syncStatus.js";
import { rideCommandsFrom } from "./waitingRides.js";

const guard = await import("./importGuard.js").catch(() => undefined);
const daySync = await import("./daySync.js").catch(() => undefined);

const open = async (withCredentials: boolean) => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  if (withCredentials) await library.setIntervalsCredentials("i123", "key");
  return library;
};
const thresholds: Thresholds = { ftp: 250, thresholdHeartRate: 170 };
const devices = async () => ({ ok: true as const });
const complete = (
  activities: Extract<SyncResult, { ok: true }>["activities"],
): SyncResult => ({ ok: true, end: "complete", activities });

const pretend = (
  name: string,
  connected: boolean,
  answer: () => Promise<SyncResult>,
) => {
  const ranges: DateRange[] = [];
  return {
    ranges,
    name,
    connected: () => connected,
    bring: async (range: DateRange) => {
      ranges.push(range);
      return answer();
    },
  };
};

describe("1919", () => {
  it("1919-S1 one day goes to intervals.icu with the Rider's credentials", async () => {
    const calls: unknown[][] = [];
    const commands = {
      ...rideCommandsFrom(memoryRideFileStore()),
      syncIntervals: async (...args: unknown[]) => {
        calls.push(args.slice(0, 4));
        return complete([
          { id: "a1", name: "Morning", status: "imported" },
          {
            id: "a2",
            name: "Evening",
            status: "recorded",
            message: "Already in the app",
          },
        ]);
      },
    };
    const library = await open(true);
    const context = { commands, library, thresholds };
    expect(await daySync?.syncDay("2026-12-23", context, { devices })).toEqual({
      kind: "done",
      connected: 1,
      lines: [
        { source: "Your devices", text: "Synced.", failed: false },
        { source: "intervals.icu", text: "1 new Ride.", failed: false },
      ],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toEqual({ from: "2026-12-23", to: "2026-12-23" });
    expect(calls[0]?.[1]).toEqual({ athleteId: "i123", apiKey: "key" });
    expect(calls[0]?.[3]).toEqual(thresholds);

    const bare = { commands, library: await open(false), thresholds };
    expect(await daySync?.syncDay("2026-12-23", bare, { devices })).toEqual({
      kind: "done",
      connected: 0,
      lines: [{ source: "Your devices", text: "Synced.", failed: false }],
    });
    expect(calls).toHaveLength(1);

    const noFtp = {
      ...context,
      thresholds: { ftp: null, thresholdHeartRate: 170 },
    };
    expect(daySync?.askFtpFirst(noFtp)).toBe(true);
    expect(daySync?.askFtpFirst(context)).toBe(false);
    expect(
      daySync?.askFtpFirst({ ...bare, thresholds: noFtp.thresholds }),
    ).toBe(false);
  });

  it("1919-S2 each connected service is asked once and one failing does not stop the others", async () => {
    const context = {
      commands: rideCommandsFrom(memoryRideFileStore()),
      library: await open(false),
      thresholds,
    };
    const down = async () => ({
      ok: false as const,
      reason: "No connection to the server.",
    });
    const run = async (alpha: SyncResult, gamma: () => Promise<SyncResult>) => {
      const a = pretend("Alpha", true, async () => alpha);
      const b = pretend("Beta", false, async () => alpha);
      const g = pretend("Gamma", true, gamma);
      const result = await daySync?.syncDay("2026-12-23", context, {
        services: [a, b, g],
        devices: down,
      });
      const day = { from: "2026-12-23", to: "2026-12-23" };
      expect(a.ranges).toEqual(daySync ? [day] : []);
      expect(g.ranges).toEqual(daySync ? [day] : []);
      expect(b.ranges).toEqual([]);
      return result;
    };
    expect(
      await run(
        complete([
          { id: "x1", name: "A", status: "imported" },
          { id: "x2", name: "B", status: "imported" },
        ]),
        async () => {
          throw new Error("Gamma is down.");
        },
      ),
    ).toEqual({
      kind: "done",
      connected: 2,
      lines: [
        {
          source: "Your devices",
          text: "No connection to the server.",
          failed: true,
        },
        { source: "Alpha", text: "2 new Rides.", failed: false },
        { source: "Gamma", text: "Gamma is down.", failed: true },
      ],
    });
    const second = await run(complete([]), async () => ({
      ok: false,
      reason: "authentication",
      message: "Gamma did not accept your key.",
    }));
    expect(second?.kind === "done" ? second.lines.slice(1) : undefined).toEqual(
      [
        { source: "Alpha", text: "Nothing new.", failed: false },
        {
          source: "Gamma",
          text: "Gamma did not accept your key.",
          failed: true,
        },
      ],
    );
  });

  it("1919-S3 a second day sync while one runs answers busy and starts nothing", async () => {
    const context = {
      commands: rideCommandsFrom(memoryRideFileStore()),
      library: await open(false),
      thresholds,
    };
    let count = 0;
    let asked: () => void = () => {};
    const askedP = new Promise<void>((r) => {
      asked = r;
    });
    let answer: (r: SyncResult) => void = () => {};
    const answerP = new Promise<SyncResult>((r) => {
      answer = r;
    });
    const service = {
      name: "Slow",
      connected: () => true,
      bring: () => {
        count += 1;
        asked();
        return answerP;
      },
    };
    const options = { services: [service], devices };
    expect(daySync).toBeDefined();
    const first = daySync?.syncDay("2026-12-23", context, options);
    await askedP;
    expect(count).toBe(1);
    expect(await daySync?.syncDay("2026-12-22", context, options)).toEqual({
      kind: "busy",
    });
    expect(count).toBe(1);
    answer(complete([]));
    expect((await first)?.kind).toBe("done");
    expect(count).toBe(1);
  });

  it("1927-S1 an import started while a day sync runs answers busy and runs nothing", async () => {
    const context = {
      commands: rideCommandsFrom(memoryRideFileStore()),
      library: await open(false),
      thresholds,
    };
    let asked: () => void = () => {};
    const askedP = new Promise<void>((r) => {
      asked = r;
    });
    let answer: (r: SyncResult) => void = () => {};
    const answerP = new Promise<SyncResult>((r) => {
      answer = r;
    });
    const slow = {
      name: "slow",
      connected: () => true,
      bring: () => {
        asked();
        return answerP;
      },
    };
    const first = daySync?.syncDay("2026-12-23", context, {
      services: [slow],
      devices,
    });
    await askedP;
    let worked = 0;
    expect(
      await guard?.oneImportAtATime(async () => {
        worked += 1;
      }),
    ).toEqual({ kind: "busy" });
    expect(worked).toBe(0);
    answer(complete([]));
    expect((await first)?.kind).toBe("done");
    expect(await guard?.oneImportAtATime(async () => 7)).toEqual({
      kind: "ran",
      value: 7,
    });
  });

  it("1927-S2 a day sync while an import holds the guard answers busy and starts nothing", async () => {
    const context = {
      commands: rideCommandsFrom(memoryRideFileStore()),
      library: await open(false),
      thresholds,
    };
    let brought = 0;
    let deviceCalls = 0;
    const service = {
      name: "svc",
      connected: () => true,
      bring: async () => {
        brought += 1;
        return complete([]);
      },
    };
    const counted = async () => {
      deviceCalls += 1;
      return { ok: true as const };
    };
    let release: () => void = () => {};
    const heldP = new Promise<void>((r) => {
      release = r;
    });
    const holding = guard?.oneImportAtATime(() => heldP);
    const options = { services: [service], devices: counted };
    expect(await daySync?.syncDay("2026-12-22", context, options)).toEqual({
      kind: "busy",
    });
    expect(brought).toBe(0);
    expect(deviceCalls).toBe(0);
    release();
    await holding;
    expect((await daySync?.syncDay("2026-12-22", context, options))?.kind).toBe(
      "done",
    );
    expect(deviceCalls).toBe(1);
  });

  it("1919-S4 syncRidesNow answers when the registered Ride sync ends", async () => {
    registerSyncRun("rides", async () => ({ ok: true }));
    let answer: unknown;
    void syncRidesNow().then((v) => {
      answer = v;
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(answer).toEqual({ ok: true });
  });

  it("1928-S4 the day sync asks the devices again after a service brought a Ride, and says Synced only when true", async () => {
    const context = {
      commands: rideCommandsFrom(memoryRideFileStore()),
      library: await open(false),
      thresholds,
    };
    const run = async (
      answers: Array<{ ok: true } | { ok: false; reason: string }>,
      alphaAnswer: SyncResult,
    ) => {
      let calls = 0;
      const alpha = pretend("alpha", true, async () => alphaAnswer);
      const result = await daySync?.syncDay("2026-12-23", context, {
        services: [alpha],
        devices: async () => answers[calls++] ?? { ok: true },
      });
      return { calls, result };
    };
    const one = complete([{ id: "a1", name: "A", status: "imported" }]);
    const good = await run([{ ok: true }, { ok: true }], one);
    expect(good.calls).toBe(2);
    expect(good.result).toMatchObject({
      lines: [
        { source: "Your devices", text: "Synced.", failed: false },
        { source: "alpha" },
      ],
    });
    const down = "No connection to the server.";
    const bad = await run([{ ok: true }, { ok: false, reason: down }], one);
    expect(bad.calls).toBe(2);
    expect(bad.result).toMatchObject({
      lines: [
        { source: "Your devices", text: down, failed: true },
        { source: "alpha" },
      ],
    });
    const none = await run([{ ok: true }], complete([]));
    expect(none.calls).toBe(1);
  });
});

describe("1935", () => {
  const lineFor = async (answer: SyncResult) => {
    const library = await open(true);
    const r = await daySync?.syncDay(
      "2026-12-24",
      {
        commands: rideCommandsFrom(memoryRideFileStore()),
        library,
        thresholds,
      },
      {
        services: [pretend("Alpha", true, async () => answer)],
        devices,
      },
    );
    return r?.kind === "done" ? r.lines.find((l) => l.source === "Alpha") : r;
  };
  const act = (
    name: string,
    status: "no-file" | "failed" | "recorded" | "duplicate",
    message: string,
  ) => ({ id: name, name, status, message }) as const;
  it("1935-S3 names each Ride not brought in and why", async () => {
    expect(
      await lineFor(complete([act("Morning", "no-file", "No file available")])),
    ).toEqual({
      source: "Alpha",
      text: "Not brought in: Morning (No file available).",
      failed: true,
    });
    expect(
      await lineFor(
        complete([
          { id: "l", name: "Lunch", status: "imported" },
          act("Evening", "failed", "Bad file"),
        ]),
      ),
    ).toEqual({
      source: "Alpha",
      text: "1 new Ride. Not brought in: Evening (Bad file).",
      failed: true,
    });
    expect(
      await lineFor(
        complete([
          act("Old", "recorded", "Deleted earlier, so it was not brought back"),
        ]),
      ),
    ).toEqual({
      source: "Alpha",
      text: "Not brought in: Old (Deleted earlier, so it was not brought back).",
      failed: true,
    });
    expect(
      await lineFor({
        ok: true,
        end: "complete",
        activities: [],
        unreadable: 1,
      }),
    ).toEqual({
      source: "Alpha",
      text: "Not brought in: 1 with no details from Alpha.",
      failed: true,
    });
  });
  it("1935-S4 Rides btc already has are not named", async () => {
    expect(
      await lineFor(
        complete([
          act("A", "recorded", "Already in the app"),
          act("B", "duplicate", "Already imported"),
          act("C", "no-file", "No file available"),
        ]),
      ),
    ).toEqual({
      source: "Alpha",
      text: "Not brought in: C (No file available).",
      failed: true,
    });
  });
});
