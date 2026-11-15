import { type Link, linkedPair } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createRemoteHost } from "./remoteHost.js";
import {
  handshakeKey,
  hostConfirmed,
  hostPairing,
  type PairingStorage,
  pairingLink,
  remotePairing,
  secretFromFragment,
} from "./remotePairing.js";

function memoryStorage(): PairingStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const brokenStorage = (): PairingStorage => {
  const fail = () => {
    throw new Error("storage unavailable");
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
};

function setup(storage: PairingStorage | null = memoryStorage()) {
  const made: { secret: string; link: Link; remoteEnd: Link }[] = [];
  const host = createRemoteHost({
    pairing: hostPairing(() => storage),
    confirmed: hostConfirmed(() => storage),
    makeLink(secret) {
      const [link, remoteEnd] = linkedPair();
      made.push({ secret, link, remoteEnd });
      return link;
    },
  });
  return { host, made, storage };
}

describe("the Remote on the host", () => {
  it("has no Remote until one is paired, and connects nothing", () => {
    const { host, made } = setup();
    host.start();
    expect(host.secret()).toBeNull();
    expect(made).toEqual([]);
  });

  it("pairing remembers the secret and connects while the app is open", () => {
    const { host, made, storage } = setup();
    host.start();
    host.pair();
    const [first] = made;
    expect(first?.link.state()).toBe("waiting");
    first?.remoteEnd.connect();
    expect(host.connected()).toBe(true);
    const again = createRemoteHost({
      pairing: hostPairing(() => storage),
      makeLink: () => linkedPair()[0],
    });
    expect(again.secret()).toBe(host.secret());
  });

  it("waits for the phone until one has connected, and remembers that it did", () => {
    const { host, made, storage } = setup();
    host.start();
    expect(host.waiting()).toBe(false);
    host.pair();
    expect(host.waiting()).toBe(true);
    made[0]?.remoteEnd.connect();
    expect(host.waiting()).toBe(false);
    const again = createRemoteHost({
      pairing: hostPairing(() => storage),
      confirmed: hostConfirmed(() => storage),
      makeLink: () => linkedPair()[0],
    });
    expect(again.waiting()).toBe(false);
    host.pair();
    expect(host.waiting()).toBe(true);
    host.forget();
    expect(host.waiting()).toBe(false);
  });

  it("pairing another Remote replaces the first and closes its link", () => {
    const { host, made } = setup();
    host.start();
    host.pair();
    const firstSecret = host.secret();
    host.pair();
    expect(host.secret()).not.toBe(firstSecret);
    expect(made[0]?.link.state()).toBe("idle");
    expect(made).toHaveLength(2);
  });

  it("forgetting stops the connection and removes the pairing", () => {
    const { host, made, storage } = setup();
    host.start();
    host.pair();
    made[0]?.remoteEnd.connect();
    host.forget();
    expect(host.secret()).toBeNull();
    expect(host.connected()).toBe(false);
    expect(made[0]?.link.state()).toBe("idle");
    expect(hostPairing(() => storage).read()).toBeNull();
  });

  it("connects a remembered pairing when the app opens, and not before", () => {
    const storage = memoryStorage();
    hostPairing(() => storage).write("a".repeat(32));
    const { host, made } = setup(storage);
    expect(made).toEqual([]);
    host.start();
    expect(made.map((m) => m.secret)).toEqual(["a".repeat(32)]);
    host.stop();
    expect(made[0]?.link.state()).toBe("idle");
  });

  it("tells subscribers when the connection changes", () => {
    const { host, made } = setup();
    let calls = 0;
    host.subscribe(() => calls++);
    host.start();
    host.pair();
    const before = calls;
    made[0]?.remoteEnd.connect();
    expect(calls).toBeGreaterThan(before);
  });

  it("works for the session when storage is unavailable", () => {
    const { host, made } = setup(brokenStorage());
    host.start();
    host.pair();
    expect(host.secret()).not.toBeNull();
    expect(made).toHaveLength(1);
    host.forget();
    expect(host.secret()).toBeNull();
  });

  it("works when storage cannot be reached at all", () => {
    const { host } = setup(null);
    host.start();
    host.pair();
    expect(host.secret()).not.toBeNull();
  });
});

describe("pairing details", () => {
  it("puts the secret only in the link's fragment", () => {
    const link = pairingLink("https://app.test/devices", "b".repeat(32));
    const url = new URL(link);
    expect(url.pathname).toBe("/remote.html");
    expect(url.search).toBe("");
    expect(url.hash).toBe(`#${"b".repeat(32)}`);
    expect(secretFromFragment(url.hash)).toBe("b".repeat(32));
  });

  it("ignores a fragment that is not a pairing secret", () => {
    expect(secretFromFragment("#nope")).toBeNull();
    expect(secretFromFragment("")).toBeNull();
  });

  it("derives a different key from the secret, so the secret never goes to the server", async () => {
    const secret = "c".repeat(32);
    const key = await handshakeKey(secret);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain(secret);
  });

  it("keeps the Remote's own memory apart from the host's", () => {
    const storage = memoryStorage();
    remotePairing(() => storage).write("d".repeat(32));
    expect(hostPairing(() => storage).read()).toBeNull();
    expect(remotePairing(() => storage).read()).toBe("d".repeat(32));
  });
});
