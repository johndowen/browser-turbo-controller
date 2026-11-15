import { describe, expect, it } from "vitest";
import { keepAwake, type VisibilityHost } from "./wakeLock.js";

function fakeDoc(initial = "visible") {
  const listeners = new Set<() => void>();
  let state = initial;
  const doc: VisibilityHost = {
    get visibilityState() {
      return state;
    },
    addEventListener: (_t, l) => listeners.add(l),
    removeEventListener: (_t, l) => listeners.delete(l),
  };
  const change = (next: string) => {
    state = next;
    for (const l of listeners) l();
  };
  return { doc, listeners, change };
}

function fakeNav() {
  const log = { requests: 0, releases: 0 };
  const nav = {
    wakeLock: {
      request: async () => {
        log.requests++;
        return {
          release: async () => {
            log.releases++;
          },
        };
      },
    },
  };
  return { nav, log };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("keepAwake", () => {
  it("requests a screen lock and releases it on stop", async () => {
    const { nav, log } = fakeNav();
    const { doc, listeners } = fakeDoc();
    const awake = keepAwake(nav, doc);
    await tick();
    expect(log.requests).toBe(1);
    awake.stop();
    await tick();
    expect(log.releases).toBe(1);
    expect(listeners.size).toBe(0);
  });

  it("asks again when the page becomes visible", async () => {
    const { nav, log } = fakeNav();
    const { doc, change } = fakeDoc();
    keepAwake(nav, doc);
    await tick();
    change("hidden");
    await tick();
    expect(log.requests).toBe(1);
    change("visible");
    await tick();
    expect(log.requests).toBe(2);
  });

  it("does not ask while hidden", async () => {
    const { nav, log } = fakeNav();
    const { doc } = fakeDoc("hidden");
    keepAwake(nav, doc);
    await tick();
    expect(log.requests).toBe(0);
  });

  it("carries on where Wake Lock is unsupported or refused", async () => {
    const { doc } = fakeDoc();
    expect(() => keepAwake({}, doc).stop()).not.toThrow();
    const refusing = {
      wakeLock: {
        request: async () => {
          throw new Error("denied");
        },
      },
    };
    const awake = keepAwake(refusing, doc);
    await tick();
    expect(() => awake.stop()).not.toThrow();
  });
});
