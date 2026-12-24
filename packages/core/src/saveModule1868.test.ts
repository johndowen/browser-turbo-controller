import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as sm from "./saveModule.js";
import { backoffMs as syncBackoff } from "./settingsSync.js";

const waits = () => {
  const list: number[] = [];
  return { list, wait: async (ms: number) => void list.push(ms) };
};

describe("1868", () => {
  it("1868-S1 retries a throw and a failure, then saves with waits 5000 and 10000", async () => {
    const w = waits();
    let n = 0;
    const attempt = async () => {
      n += 1;
      if (n === 1) throw new Error("down");
      return n === 2
        ? ({ kind: "failed" } as const)
        : ({ kind: "saved", value: 7 } as const);
    };
    expect(await sm.saveWithTries(attempt, { wait: w.wait })).toEqual({
      ok: true,
      value: 7,
    });
    expect(n).toBe(3);
    expect(w.list).toEqual([5000, 10000]);
  });
  it("1868-S2 stops after 3 failures and a refusal stops at once", async () => {
    const a = waits();
    let n = 0;
    expect(
      await sm.saveWithTries(
        async () => {
          n += 1;
          return { kind: "failed" };
        },
        { wait: a.wait },
      ),
    ).toEqual({ ok: false, refused: false });
    expect(n).toBe(3);
    expect(a.list).toEqual([5000, 10000]);
    const b = waits();
    let m = 0;
    expect(
      await sm.saveWithTries(
        async () => {
          m += 1;
          return { kind: "refused", reason: "Bad ride facts." };
        },
        { wait: b.wait },
      ),
    ).toEqual({ ok: false, refused: true, reason: "Bad ride facts." });
    expect(m).toBe(1);
    expect(b.list).toEqual([]);
  });
  it("1868-S3 the tries and the waits", () => {
    expect(sm.MAX_TRIES).toBe(3);
    expect(sm.triesLeft(2)).toBe(true);
    expect(sm.triesLeft(3)).toBe(false);
    expect(sm.backoffMs(1)).toBe(5000);
    expect(sm.backoffMs(2)).toBe(10000);
    expect(sm.backoffMs(10)).toBe(300000);
    expect(syncBackoff).toBe(sm.backoffMs);
  });
  it("1868-S4 settingsSync and rideDebrief use the save module", () => {
    const sync = readFileSync(
      new URL("./settingsSync.ts", import.meta.url),
      "utf8",
    );
    const debrief = readFileSync(
      new URL("../../server/api/_lib/rideDebrief.ts", import.meta.url),
      "utf8",
    );
    expect(sync).not.toContain("export const backoffMs =");
    expect(debrief).not.toContain("MAX_ATTEMPTS");
    expect(debrief).toMatch(/triesLeft,?[\s\S]*from "@turbo\/core"/);
  });
});
