import { linkedPair } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createRemoteHost } from "./remoteHost.js";
import {
  hostConfirmed,
  hostPairing,
  type PairingStorage,
} from "./remotePairing.js";

const mod = await import("./RemotePairingWait.js").catch(() => ({
  RemotePairingWait: undefined,
}));
function wait() {
  if (typeof mod.RemotePairingWait !== "function")
    expect.fail("RemotePairingWait is not a function");
  return mod.RemotePairingWait;
}

function setup() {
  const data = new Map<string, string>();
  const storage: PairingStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
  const ends: ReturnType<typeof linkedPair>[] = [];
  const host = createRemoteHost({
    pairing: hostPairing(() => storage),
    confirmed: hostConfirmed(() => storage),
    makeLink() {
      const pair = linkedPair();
      ends.push(pair);
      return pair[0];
    },
  });
  host.start();
  host.pair();
  return { host, ends };
}

describe("1612 the Connect Remote dialog wait text", () => {
  it("1612-S1 a link that gave up says so and offers one Try again", () => {
    const RemotePairingWait = wait();
    const { host, ends } = setup();
    ends[0]?.[0].close();
    const html = renderToStaticMarkup(<RemotePairingWait remote={host} />);
    expect(html).toContain("Couldn&#x27;t find your phone");
    expect(html.match(/Try again/g)?.length).toBe(1);
    expect(html).not.toContain("Waiting for your phone to scan the QR");
  });
  it("1612-S2 a waiting link keeps the waiting text and no Try again", () => {
    const RemotePairingWait = wait();
    const { host } = setup();
    const html = renderToStaticMarkup(<RemotePairingWait remote={host} />);
    expect(html).toContain("Waiting for your phone to scan the QR");
    expect(html).not.toContain("Try again");
  });
  it("1612-S3 pressing Try again looks again", () => {
    const RemotePairingWait = wait();
    const { host, ends } = setup();
    ends[0]?.[0].close();
    const tree = RemotePairingWait({ remote: host });
    const kids = [tree.props.children].flat();
    const btn = kids.find(
      (c: { props?: { children?: unknown } }) =>
        c?.props?.children === "Try again",
    );
    btn?.props.onClick();
    expect(host.gaveUp()).toBe(false);
    expect(ends[0]?.[0].state()).toBe("waiting");
  });
});
