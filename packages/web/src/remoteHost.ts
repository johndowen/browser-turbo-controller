import type { Link } from "@turbo/core";
import { hostPairing, newSecret } from "./remotePairing.js";

export interface RemoteHost {
  secret(): string | null;
  connected(): boolean;
  pair(): void;
  forget(): void;
  start(): void;
  stop(): void;
  subscribe(listener: () => void): () => void;
  publish(message: string): void;
  send(message: string): void;
  onMessage(listener: (message: string) => void): () => void;
}

export function createRemoteHost(deps: {
  pairing?: ReturnType<typeof hostPairing>;
  makeLink: (secret: string) => Link;
}): RemoteHost {
  const pairing = deps.pairing ?? hostPairing();
  const listeners = new Set<() => void>();
  let secret: string | null = pairing.read();
  let link: Link | null = null;
  let unwatch: (() => void) | null = null;
  let started = false;
  let latest: string | null = null;
  const messages = new Set<(message: string) => void>();
  let unmessage: (() => void) | null = null;

  const changed = () => {
    for (const listener of [...listeners]) listener();
  };

  const disconnect = () => {
    unwatch?.();
    unwatch = null;
    unmessage?.();
    unmessage = null;
    link?.close();
    link = null;
  };

  const connect = () => {
    disconnect();
    if (!started || secret === null) return;
    const mine = deps.makeLink(secret);
    link = mine;
    unwatch = mine.onState((state) => {
      if (state === "connected" && latest !== null) mine.send(latest);
      changed();
    });
    unmessage = mine.onMessage((message) => {
      for (const listener of [...messages]) listener(message);
    });
    mine.connect();
  };

  return {
    secret: () => secret,
    connected: () => link?.state() === "connected",
    pair() {
      secret = newSecret();
      pairing.write(secret);
      connect();
      changed();
    },
    forget() {
      secret = null;
      pairing.clear();
      disconnect();
      changed();
    },
    start() {
      started = true;
      secret = pairing.read() ?? secret;
      connect();
      changed();
    },
    stop() {
      started = false;
      disconnect();
      changed();
    },
    publish(message) {
      latest = message;
      if (link?.state() === "connected") link.send(message);
    },
    send(message) {
      if (link?.state() === "connected") link.send(message);
    },
    onMessage(listener) {
      messages.add(listener);
      return () => messages.delete(listener);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
