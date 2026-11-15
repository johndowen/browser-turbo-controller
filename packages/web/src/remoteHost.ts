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

  const changed = () => {
    for (const listener of [...listeners]) listener();
  };

  const disconnect = () => {
    unwatch?.();
    unwatch = null;
    link?.close();
    link = null;
  };

  const connect = () => {
    disconnect();
    if (!started || secret === null) return;
    link = deps.makeLink(secret);
    unwatch = link.onState(changed);
    link.connect();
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
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
