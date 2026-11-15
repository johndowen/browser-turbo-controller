export type LinkState =
  | "idle"
  | "waiting"
  | "connecting"
  | "unreachable"
  | "connected";

export interface Link {
  connect(): void;
  close(): void;
  send(message: string): void;
  onMessage(listener: (message: string) => void): () => void;
  onState(listener: (state: LinkState) => void): () => void;
  state(): LinkState;
}

interface End {
  readonly link: Link;
  current(): LinkState;
  set(next: LinkState): void;
  deliver(message: string): void;
  pairWith(other: End): void;
}

function makeEnd(): End {
  const messages = new Set<(message: string) => void>();
  const states = new Set<(state: LinkState) => void>();
  let state: LinkState = "idle";
  let peer: End | null = null;
  const set = (next: LinkState) => {
    if (state === next) return;
    state = next;
    for (const listener of [...states]) listener(next);
  };
  const link: Link = {
    connect() {
      if (state !== "idle") return;
      set("waiting");
      if (peer && peer.current() !== "idle") {
        set("connected");
        peer.set("connected");
      }
    },
    close() {
      set("idle");
      if (peer && peer.current() === "connected") peer.set("waiting");
    },
    send(message) {
      if (state === "connected") peer?.deliver(message);
    },
    onMessage(listener) {
      messages.add(listener);
      return () => messages.delete(listener);
    },
    onState(listener) {
      states.add(listener);
      return () => states.delete(listener);
    },
    state: () => state,
  };
  return {
    link,
    current: () => state,
    set,
    deliver(message) {
      for (const listener of [...messages]) listener(message);
    },
    pairWith(other) {
      peer = other;
    },
  };
}

export function linkedPair(): readonly [Link, Link] {
  const a = makeEnd();
  const b = makeEnd();
  a.pairWith(b);
  b.pairWith(a);
  return [a.link, b.link];
}
