import { linkedPair } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteCard } from "./RemoteCard.js";
import { createRemoteHost } from "./remoteHost.js";
import {
  hostConfirmed,
  hostPairing,
  type PairingStorage,
} from "./remotePairing.js";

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
  return { host, ends };
}
const render = (host: ReturnType<typeof setup>["host"]) =>
  renderToStaticMarkup(<RemoteCard remote={host} />);

describe("the Remote card on Devices", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      location: { href: "https://app.test/devices" },
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it("offers to pair when nothing is paired", () => {
    const html = render(setup().host);
    expect(html).toContain("No Remote paired");
    expect(html).toContain("Pair a Remote");
  });
  it("waits for the phone and offers Cancel before any phone connects", () => {
    const { host } = setup();
    host.pair();
    const html = render(host);
    expect(html).toContain("Waiting for your phone to scan the QR");
    expect(html).toContain("Cancel");
    expect(html).not.toContain("Pair a different Remote");
    expect(html).not.toContain("paired, not connected");
  });
  it("shows the paired state once a phone has connected", () => {
    const { host, ends } = setup();
    host.pair();
    ends[0]?.[1].connect();
    ends[0]?.[0].close();
    const html = render(host);
    expect(html).toContain("Remote paired, not connected");
    expect(html).toContain("Pair a different Remote");
    expect(html).not.toContain("Cancel");
  });
});
