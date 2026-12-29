import { afterEach, describe, expect, it, vi } from "vitest";
import type { InnerPageWindow } from "./innerPage.js";

const mod = await import("./innerPage.js").catch(() => undefined);

type Entry = Record<string, unknown>;

function fake() {
  const entries: Entry[] = [{ usr: null, key: "cal", idx: 2 }];
  let at = 0;
  const listeners: Array<() => void> = [];
  const scrolls: Array<[number, number]> = [];
  const state = { scrollY: 640 };
  const pushState = vi.fn((data: unknown) => {
    entries.splice(at + 1, entries.length, Object(data));
    at += 1;
  });
  const step = () => {
    at -= 1;
    for (const l of [...listeners]) l();
  };
  const back = vi.fn(step);
  const win: InnerPageWindow = {
    history: {
      get state() {
        return entries[at];
      },
      pushState,
      back,
    },
    get scrollY() {
      return state.scrollY;
    },
    scrollTo(x: number, y: number) {
      scrolls.push([x, y]);
      state.scrollY = y;
    },
    addEventListener(_t, l) {
      listeners.push(l);
    },
    removeEventListener(_t, l) {
      const i = listeners.indexOf(l);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  return {
    win,
    pushState,
    back,
    step,
    scrolls,
    current: () => entries[at],
    replace: (e: Entry) => {
      entries[at] = e;
    },
  };
}

const closers: Array<() => void> = [];
afterEach(async () => {
  for (const c of closers.splice(0)) c();
  await Promise.resolve();
});
const open = (w: InnerPageWindow | null, onBack: () => void) => {
  const c = mod?.openInnerPage(w, onBack) ?? (() => undefined);
  closers.push(c);
  return c;
};
const last = (s: Array<[number, number]>) => s[s.length - 1];

describe("2190-S1 a Ride's page owns one history entry", () => {
  it("2190-S1 a swipe back closes it once and the returned function restores the scroll", () => {
    const f = fake();
    const onBack = vi.fn();
    const close = open(f.win, onBack);
    expect(f.pushState).toHaveBeenCalledTimes(1);
    expect(f.pushState).toHaveBeenCalledWith(
      { usr: null, key: "cal", idx: 2, innerPage: expect.any(String) },
      "",
    );
    expect(last(f.scrolls)).toEqual([0, 0]);
    expect(mod?.innerPageOpen()).toBe(true);
    f.step();
    expect(onBack).toHaveBeenCalledTimes(1);
    close();
    expect(f.back).not.toHaveBeenCalled();
    expect(last(f.scrolls)).toEqual([0, 640]);
    expect(mod?.innerPageOpen()).toBe(false);
  });
  it("2190-S1 (b) the Back button steps back once and does not call onBack", async () => {
    const f = fake();
    const onBack = vi.fn();
    open(f.win, onBack)();
    await Promise.resolve();
    expect(f.back).toHaveBeenCalledTimes(1);
    expect(f.current()).toEqual({ usr: null, key: "cal", idx: 2 });
    expect(onBack).not.toHaveBeenCalled();
    expect(last(f.scrolls)).toEqual([0, 640]);
  });
  it("2190-S1 (c) closeInnerPage calls onBack of the open page", () => {
    const f = fake();
    const onBack = vi.fn();
    const close = open(f.win, onBack);
    expect(mod?.closeInnerPage()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
    close();
    expect(mod?.closeInnerPage()).toBe(false);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
  it("2190-S1 (d) another screen replacing the entry leaves history alone", async () => {
    const f = fake();
    const close = open(f.win, vi.fn());
    f.replace({ usr: null, key: "fit", idx: 2 });
    close();
    await Promise.resolve();
    expect(f.back).not.toHaveBeenCalled();
    expect(last(f.scrolls)).toEqual([0, 0]);
  });
  it("2190-S1 (e) a close and reopen at once keeps one entry", async () => {
    const f = fake();
    open(f.win, vi.fn())();
    open(f.win, vi.fn());
    await Promise.resolve();
    expect(f.pushState).toHaveBeenCalledTimes(1);
    expect(f.back).not.toHaveBeenCalled();
    expect(mod?.innerPageOpen()).toBe(true);
  });
  it("2190-S1 (f) with no window closeInnerPage still calls onBack", () => {
    const onBack = vi.fn();
    open(null, onBack);
    expect(mod?.closeInnerPage()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("2195-S1 a close that is asked about keeps the page", () => {
  const pending = () => {
    const settle: Array<(v: boolean) => void> = [];
    const onBack = vi.fn(() => new Promise<boolean>((r) => settle.push(r)));
    return { settle, onBack };
  };
  const flush = async () => {
    for (let i = 0; i < 3; i++) await Promise.resolve();
  };
  it("2195-S1 a refused swipe back pushes the same entry again and a granted one does not", async () => {
    const f = fake();
    const { settle, onBack } = pending();
    const close = open(f.win, onBack);
    f.step();
    expect(onBack).toHaveBeenCalledTimes(1);
    settle[0]?.(false);
    await flush();
    expect(f.pushState).toHaveBeenCalledTimes(2);
    const [first, second] = f.pushState.mock.calls.map((c) => c[0]);
    const m = Object(first).innerPage;
    expect(typeof m).toBe("string");
    expect(second).toEqual({ usr: null, key: "cal", idx: 2, innerPage: m });
    expect(f.current()).toEqual({
      usr: null,
      key: "cal",
      idx: 2,
      innerPage: m,
    });
    expect(mod?.innerPageOpen()).toBe(true);
    expect(f.back).not.toHaveBeenCalled();
    f.step();
    expect(onBack).toHaveBeenCalledTimes(2);
    settle[1]?.(true);
    await flush();
    close();
    expect(f.pushState).toHaveBeenCalledTimes(2);
    expect(f.back).not.toHaveBeenCalled();
    expect(mod?.innerPageOpen()).toBe(false);
  });
  it("2195-S1 (b) a granted swipe back pushes nothing", async () => {
    const f = fake();
    open(
      f.win,
      vi.fn(() => Promise.resolve(true)),
    );
    f.step();
    await flush();
    expect(f.pushState).toHaveBeenCalledTimes(1);
  });
  it("2195-S1 (c) closeInnerPage refused leaves the entry alone", async () => {
    const f = fake();
    const onBack = vi.fn(() => Promise.resolve(false));
    open(f.win, onBack);
    const m = Object(f.current()).innerPage;
    expect(mod?.closeInnerPage()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
    await flush();
    expect(f.pushState).toHaveBeenCalledTimes(1);
    expect(Object(f.current()).innerPage).toBe(m);
  });
});
