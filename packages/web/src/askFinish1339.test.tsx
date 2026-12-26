import { memoryRideFileStore, Ride } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { FinishSaved } from "./finishSave.js";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

class Node_ {
  childNodes: Node_[] = [];
  parentNode: Node_ | null = null;
  attrs: Record<string, string> = {};
  styles = { setProperty() {}, removeProperty() {} };
  get style() {
    return this.styles;
  }
  handlers = new Map<string, ((e: unknown) => void)[]>();
  nodeType: number;
  constructor(
    public nodeName: string,
    public data = "",
  ) {
    this.nodeType = nodeName === "#text" ? 3 : nodeName === "#comment" ? 8 : 1;
  }
  get ownerDocument(): unknown {
    return Reflect.get(globalThis, "document");
  }
  get tagName() {
    return this.nodeName.toUpperCase();
  }
  get firstChild(): Node_ | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): Node_ | null {
    const p = this.parentNode;
    return p ? (p.childNodes[p.childNodes.indexOf(this) + 1] ?? null) : null;
  }
  get textContent(): string {
    return this.nodeType === 1
      ? this.childNodes.map((c) => c.textContent).join("")
      : this.data;
  }
  set textContent(v: string) {
    this.childNodes = v ? [new Node_("#text", v)] : [];
    for (const c of this.childNodes) c.parentNode = this;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get nodeValue() {
    return this.data;
  }
  appendChild(c: Node_) {
    return this.insertBefore(c, null);
  }
  insertBefore(c: Node_, ref: Node_ | null) {
    c.parentNode?.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(c);
    else this.childNodes.splice(i, 0, c);
    c.parentNode = this;
    return c;
  }
  removeChild(c: Node_) {
    this.childNodes = this.childNodes.filter((x) => x !== c);
    c.parentNode = null;
    return c;
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  getBoundingClientRect() {
    return { width: 0, height: 0 };
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: (e: unknown) => void) {
    this.handlers.set(
      type,
      (this.handlers.get(type) ?? []).filter((x) => x !== fn),
    );
  }
  contains(n: Node_ | null): boolean {
    return n === this || this.childNodes.some((c) => c.contains(n));
  }
  all(): Node_[] {
    return [this, ...this.childNodes.flatMap((c) => c.all())];
  }
}

class Doc extends Node_ {
  activeElement = null;
  defaultView: unknown = globalThis;
  visibilityState = "visible";
  body = new Node_("body");
  documentElement = new Node_("html");
  constructor() {
    super("#document");
  }
  hasFocus() {
    return true;
  }
  createElement(n: string) {
    return new Node_(n);
  }
  createElementNS(_: string, n: string) {
    return new Node_(n);
  }
  createTextNode(t: string) {
    return new Node_("#text", t);
  }
  createComment(t: string) {
    return new Node_("#comment", t);
  }
}

const isElement = (v: unknown): v is Element => v instanceof Node_;

const input = {
  name: "Test",
  text: "Warmup\n- 5m 50%",
  ftp: 200,
  riderWeight: 75,
};

const startRide = () => {
  const sim = createSimulation();
  const started = Ride.start({
    ...input,
    turbo: sim.turbo,
    heartRateStrap: sim.strap,
    powerMeter: null,
    clock: sim.clock,
    file: memoryRideFileStore().file("ride"),
  });
  if (!started.ok) throw new Error(started.message);
  return { sim, ride: started.ride };
};

const props = (sim: ReturnType<typeof createSimulation>, ride: Ride) => ({
  source: { kind: "recovered" as const, ride, sim },
  ftp: 200,
  riderWeight: 75,
  rideFiles: memoryRideFileStore(),
  devices: fresh(),
  onOpenDevices: () => undefined,
  onClose: () => undefined,
});

const mount = async (
  onFinished?: (id: string) => void,
  onSave?: (id: string, mode: "send" | "list") => Promise<FinishSaved>,
) => {
  const intervals: (() => void)[] = [];
  const doc = new Doc();
  Object.assign(globalThis, {
    document: doc,
    window: globalThis,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setInterval: (fn: () => void) => intervals.push(fn),
    clearInterval() {},
    localStorage: {
      getItem: () => null,
      setItem() {},
      removeItem() {},
    },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    scrollTo() {},
    history: { pushState() {}, back() {}, go() {} },
    HTMLIFrameElement: class {},
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { sim, ride } = startRide();
  const host = new Node_("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <RideScreen
        {...props(sim, ride)}
        {...(onFinished ? { onFinished } : {})}
        {...(onSave ? { onSave } : {})}
      />,
    );
  });
  const button = (text: RegExp) => {
    const b = host
      .all()
      .find((n) => n.nodeName === "button" && text.test(n.textContent));
    if (!b) throw new Error(`no button ${text}`);
    return b;
  };
  const click = async (n: Node_) => {
    await act(async () => {
      for (const fn of host.handlers.get("click") ?? [])
        fn({
          type: "click",
          target: n,
          currentTarget: host,
          bubbles: true,
          stopPropagation() {},
          preventDefault() {},
        });
    });
  };
  const rows = () =>
    host
      .all()
      .filter(
        (n) =>
          n.nodeName === "tr" &&
          n.parentNode?.nodeName === "tbody" &&
          n.attrs["aria-label"] !== "x",
      );
  const card = () =>
    host
      .all()
      .find(
        (n) => n.attrs["aria-label"] === "Laps" && n.nodeName === "section",
      );
  const advance = async (ms: number) => {
    sim.skip(ms);
    await act(async () => {
      for (const fn of intervals) fn();
    });
  };
  return { host, button, click, rows, card, advance, ride, root, sim };
};

afterEach(() => {
  for (const k of [
    "document",
    "window",
    "addEventListener",
    "removeEventListener",
    "dispatchEvent",
    "setInterval",
    "clearInterval",
    "localStorage",
    "matchMedia",
    "scrollTo",
    "history",
    "HTMLIFrameElement",
    "IS_REACT_ACT_ENVIRONMENT",
  ])
    Reflect.deleteProperty(globalThis, k);
});

const QUESTION = "Workout complete. Finish the Ride?";

const cooldown = async (
  finished?: (id: string) => void,
  save?: (id: string, mode: "send" | "list") => Promise<FinishSaved>,
) => {
  const m = await mount(finished, save);
  m.sim.turbo.setPedalling(true);
  m.sim.turbo.setPower(150);
  await m.advance(1000);
  await m.advance(5 * 60 * 1000 + 5000);
  expect(m.ride.state.workoutSeconds).toBeGreaterThanOrEqual(
    m.ride.state.plan.durationSeconds,
  );
  return m;
};

const stop = async (m: Awaited<ReturnType<typeof mount>>) => {
  m.sim.turbo.setPedalling(false);
  for (let i = 0; i < 6; i++) await m.advance(1000);
};

const text = (m: Awaited<ReturnType<typeof mount>>) => m.host.textContent;

describe("1339 ask to finish after the Workout", () => {
  it("1339-S1 stopping pedalling in cool-down asks Finish the Ride with two buttons; not during the Workout or for other pauses", async () => {
    const m = await cooldown();
    await stop(m);
    expect(m.ride.state.pauseReason).toBe("stopped-pedalling");
    expect(text(m)).toContain(QUESTION);
    expect(m.button(/^Finish Ride$/)).toBeDefined();
    expect(m.button(/^Not yet$/)).toBeDefined();

    const during = await mount();
    during.sim.turbo.setPedalling(true);
    during.sim.turbo.setPower(150);
    await during.advance(2000);
    await stop(during);
    expect(during.ride.state.pauseReason).toBe("stopped-pedalling");
    expect(text(during)).not.toContain(QUESTION);

    const manual = await cooldown();
    await manual.click(manual.button(/^Pause$/));
    expect(manual.ride.state.phase).toBe("paused");
    expect(text(manual)).not.toContain(QUESTION);
  });

  it("1339-S2 Finish Ride finishes at once, without asking again, and shows the summary", async () => {
    const m = await cooldown();
    await stop(m);
    await m.click(m.button(/^Finish Ride$/));
    expect(m.ride.state.phase).toBe("finished");
    expect(text(m)).not.toContain(QUESTION);
    expect(text(m)).not.toContain("Finish and save this Ride?");
    expect(text(m)).toContain("Ride saved");
  });

  it("1339-S2 with onFinished it is called once with the Ride id", async () => {
    const calls: string[] = [];
    const m = await cooldown((id) => calls.push(id));
    await stop(m);
    await m.click(m.button(/^Finish Ride$/));
    expect(calls).toEqual([m.ride.id]);
  });

  it("2098-S3 Finish Ride says Saving your ride… and hands off only once the save answered", async () => {
    for (const answer of ["listed"] as const) {
      const calls: { id: string; text: string }[] = [];
      let release: (v: FinishSaved) => void = () => undefined;
      const held = new Promise<FinishSaved>((r) => {
        release = r;
      });
      let m: Awaited<ReturnType<typeof cooldown>> | undefined;
      m = await cooldown(
        (id) => calls.push({ id, text: m ? text(m) : "" }),
        () => held,
      );
      await stop(m);
      await m.click(m.button(/^Finish Ride$/));
      expect(text(m)).toContain("Saving your ride…");
      expect(calls).toEqual([]);
      await act(async () => {
        release(answer);
        await held;
      });
      expect(calls.map((c) => c.id)).toEqual([m.ride.id]);
      if (answer === "listed") expect(calls[0]?.text).toContain("Ride saved");
    }
  });

  const NOT_SAVED =
    "Your ride isn't saved to your account yet. It's safe on this device.";

  it("2104-S1 not-saved or a rejection shows the notice with Try again and Go to Calendar", async () => {
    for (const first of ["not-saved", "reject"] as const) {
      const calls: [string, string][] = [];
      const finished: string[] = [];
      const answers: (FinishSaved | "reject")[] = [first, "not-saved"];
      const m = await cooldown(
        (id) => finished.push(id),
        async (id, mode) => {
          calls.push([id, mode]);
          const a = answers.shift() ?? "listed";
          if (a === "reject") throw new Error("down");
          return a;
        },
      );
      await stop(m);
      await m.click(m.button(/^Finish Ride$/));
      expect(text(m)).toContain(NOT_SAVED);
      expect(text(m)).not.toContain("Ride saved");
      expect(finished).toEqual([]);
      await m.click(m.button(/^Try again$/));
      expect(calls).toEqual([
        [m.ride.id, "send"],
        [m.ride.id, "send"],
      ]);
      expect(text(m)).not.toContain("Ride saved");
      await m.click(m.button(/^Go to Calendar$/));
      expect(finished).toEqual([m.ride.id]);
    }
  });

  it("2104-S2 list-failed shows Ride saved with Try again only, and listed hands off", async () => {
    const calls: [string, string][] = [];
    const seen: string[] = [];
    const finished: string[] = [];
    const answers: FinishSaved[] = ["list-failed", "listed"];
    let m: Awaited<ReturnType<typeof cooldown>> | undefined;
    m = await cooldown(
      (id) => {
        finished.push(id);
        seen.push(m ? text(m) : "");
      },
      async (id, mode) => {
        calls.push([id, mode]);
        return answers.shift() ?? "listed";
      },
    );
    await stop(m);
    await m.click(m.button(/^Finish Ride$/));
    expect(text(m)).toContain("Ride saved. The Calendar can't load right now.");
    expect(finished).toEqual([]);
    expect(() => m.button(/^Go to Calendar$/)).toThrow();
    await m.click(m.button(/^Try again$/));
    expect(calls).toEqual([
      [m.ride.id, "send"],
      [m.ride.id, "list"],
    ]);
    expect(finished).toEqual([m.ride.id]);
    expect(seen[0]).toContain("Ride saved");
  });

  it("1339-S3 Not yet closes the question, stays paused, and it returns after the next auto-pause", async () => {
    const m = await cooldown();
    await stop(m);
    await m.click(m.button(/^Not yet$/));
    expect(text(m)).not.toContain(QUESTION);
    expect(m.ride.state.pauseReason).toBe("stopped-pedalling");
    m.sim.turbo.setPedalling(true);
    await m.advance(1000);
    expect(m.ride.state.phase).toBe("cooldown");
    expect(text(m)).not.toContain(QUESTION);
    await stop(m);
    expect(text(m)).toContain(QUESTION);
  });

  it("1339-S3 pedalling again closes the question; Resume closes it too", async () => {
    const a = await cooldown();
    await stop(a);
    a.sim.turbo.setPedalling(true);
    await a.advance(1000);
    expect(a.ride.state.phase).toBe("cooldown");
    expect(text(a)).not.toContain(QUESTION);

    const b = await cooldown();
    await stop(b);
    await b.click(b.button(/^Resume$/));
    expect(b.ride.state.phase).toBe("cooldown");
    expect(text(b)).not.toContain(QUESTION);
  });
});
