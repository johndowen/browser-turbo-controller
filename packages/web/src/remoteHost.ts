import type { Link } from "@turbo/core";
import { hostConfirmed, hostPairing, newSecret } from "./remotePairing.js";

export interface RemoteHost {
  secret(): string | null;
  connected(): boolean;
  waiting(): boolean;
  gaveUp(): boolean;
  pair(): void;
  forget(): void;
  needed(on: boolean): void;
  start(): void;
  stop(): void;
  resume(): void;
  subscribe(listener: () => void): () => void;
  publish(message: string): void;
  send(message: string): void;
  onMessage(listener: (message: string) => void): () => void;
}

export function createRemoteHost(deps: {
  pairing?: ReturnType<typeof hostPairing>;
  confirmed?: ReturnType<typeof hostConfirmed>;
  makeLink: (secret: string) => Link;
}): RemoteHost {
  const pairing = deps.pairing ?? hostPairing();
  const confirmed = deps.confirmed ?? hostConfirmed();
  const listeners = new Set<() => void>();
  let secret: string | null = pairing.read();
  let link: Link | null = null;
  let unwatch: (() => void) | null = null;
  let started = false;
  let wanted = true;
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
    if (!started || !wanted || secret === null) return;
    const pairedSecret = secret;
    const mine = deps.makeLink(secret);
    link = mine;
    unwatch = mine.onState((state) => {
      if (state === "connected") confirmed.write(pairedSecret);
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
    waiting: () => secret !== null && confirmed.read() !== secret,
    gaveUp: () =>
      secret !== null &&
      confirmed.read() !== secret &&
      link?.state() === "idle",
    pair() {
      secret = newSecret();
      pairing.write(secret);
      confirmed.clear();
      connect();
      changed();
    },
    forget() {
      secret = null;
      pairing.clear();
      confirmed.clear();
      disconnect();
      changed();
    },
    needed(on) {
      wanted = on;
      if (!on && link?.state() !== "connected") disconnect();
      else if (on && link === null) connect();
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
    resume() {
      if (started) link?.connect();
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
