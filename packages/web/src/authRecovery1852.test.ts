import { describe, expect, it } from "vitest";
import { type RecoveryFacts, recoverAuthLoad } from "./authRecovery.js";

const KEY = "turbo.authReload";
const mk = (
  init: Record<string, string> = {},
  o: Partial<RecoveryFacts> = {},
) => {
  const m = new Map(Object.entries(init));
  const calls = { reload: 0, report: [] as unknown[] };
  const facts: RecoveryFacts = {
    online: () => true,
    riding: () => false,
    store: {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    },
    report: (e) => void calls.report.push(e),
    reload: () => {
      calls.reload++;
      return Promise.reject(new Error("reloaded"));
    },
    ...o,
  };
  return { m, calls, facts };
};
const err = new TypeError(
  "Failed to fetch dynamically imported module: /assets/clerkAuth-abc.js",
);
const bad = () => Promise.reject(err);

describe("1852", () => {
  it("1852-S1 reloads once online and not riding", async () => {
    const t = mk();
    await expect(recoverAuthLoad(bad, t.facts)).rejects.toThrow("reloaded");
    expect(t.calls.reload).toBe(1);
    expect(t.calls.report).toEqual([err]);
    expect(t.m.get(KEY)).toBe("1");
  });
  it("1852-S2 does not reload twice", async () => {
    const t = mk({ [KEY]: "1" });
    await expect(recoverAuthLoad(bad, t.facts)).rejects.toBe(err);
    expect(t.calls.reload).toBe(0);
    expect(t.calls.report).toEqual([err]);
  });
  it("1852-S3 never offline or riding", async () => {
    for (const o of [{ online: () => false }, { riding: () => true }]) {
      const t = mk({}, o);
      await expect(recoverAuthLoad(bad, t.facts)).rejects.toBe(err);
      expect(t.calls.reload).toBe(0);
      expect(t.calls.report).toEqual([]);
      expect(t.m.get(KEY) ?? null).toBeNull();
    }
  });
  it("1852-S5 blocked storage does not reload", async () => {
    const boom = () => {
      throw new Error("blocked");
    };
    const t = mk(
      {},
      { store: { getItem: boom, setItem: boom, removeItem: boom } },
    );
    await expect(recoverAuthLoad(bad, t.facts)).rejects.toBe(err);
    expect(t.calls.reload).toBe(0);
  });
  it("1852-S4 success clears the mark", async () => {
    const t = mk({ [KEY]: "1" });
    await expect(
      recoverAuthLoad(() => Promise.resolve({ ok: 1 }), t.facts),
    ).resolves.toEqual({ ok: 1 });
    expect(t.calls.reload).toBe(0);
    expect(t.calls.report).toEqual([]);
    expect(t.m.get(KEY) ?? null).toBeNull();
  });
});
