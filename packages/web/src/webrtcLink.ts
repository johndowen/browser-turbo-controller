import {
  type ConnectionDetails,
  type HandshakeSlot,
  type Link,
  type LinkState,
  parseConnectionDetails,
} from "@turbo/core";

const STUN_SERVERS = ["stun:stun.l.google.com:19302"];
const POLL_MS = 2000;
const OFFER_LIFETIME_MS = 25_000;
const SLOW_OFFER_LIFETIME_MS = 50_000;
const FAST_POLL_WINDOW_MS = 60_000;
const MAX_POLL_MS = 16_000;
const POLL_BACKOFF_STEP_MS = 30_000;
export const IDLE_GIVE_UP_MS = 10 * 60_000;
export const CONNECT_GIVE_UP_MS = 60_000;
const GATHER_TIMEOUT_MS = 3000;

export interface Handshake {
  get(slot: HandshakeSlot): Promise<ConnectionDetails | null>;
  put(slot: HandshakeSlot, details: ConnectionDetails): Promise<boolean>;
  remove(slot: HandshakeSlot): Promise<void>;
}

export function handshakeClient(
  key: string | Promise<string>,
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
  base = "/api/handshake",
): Handshake {
  const address = async (slot: HandshakeSlot) =>
    `${base}?key=${encodeURIComponent(await key)}&slot=${slot}`;
  return {
    async get(slot) {
      try {
        const response = await fetchFn(await address(slot), {
          cache: "no-store",
        });
        if (!response.ok) return null;
        return parseConnectionDetails(await response.text(), slot);
      } catch {
        return null;
      }
    },
    async put(slot, details) {
      try {
        const response = await fetchFn(await address(slot), {
          method: "PUT",
          body: JSON.stringify(details),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
    async remove(slot) {
      try {
        await fetchFn(await address(slot), {
          method: "DELETE",
          keepalive: true,
        });
      } catch {}
    },
  };
}

export type Role = "host" | "remote";

interface Environment {
  readonly createPeer: () => RTCPeerConnection;
  readonly newId: () => string;
  readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly visibility?: {
    readonly visible: () => boolean;
    readonly onChange: (listener: () => void) => () => void;
  };
}

const browserEnvironment: Environment = {
  visibility: {
    visible: () => document.visibilityState !== "hidden",
    onChange: (listener) => {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
  },
  createPeer: () =>
    new RTCPeerConnection({ iceServers: [{ urls: STUN_SERVERS }] }),
  newId: () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
  sleep: (ms, signal) =>
    new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener("abort", done);
    }),
};

function gathered(peer: RTCPeerConnection, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (peer.iceGatheringState === "complete") return resolve();
    const finish = () => {
      clearTimeout(timer);
      peer.removeEventListener("icegatheringstatechange", check);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const check = () => {
      if (peer.iceGatheringState === "complete") finish();
    };
    const timer = setTimeout(finish, GATHER_TIMEOUT_MS);
    peer.addEventListener("icegatheringstatechange", check);
    signal.addEventListener("abort", finish);
  });
}

function opened(
  channel: RTCDataChannel,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (channel.readyState === "open") return resolve(true);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      channel.removeEventListener("open", onOpen);
      channel.removeEventListener("close", onClose);
      signal.removeEventListener("abort", onClose);
      resolve(ok);
    };
    const onOpen = () => finish(true);
    const onClose = () => finish(false);
    const timer = setTimeout(onClose, timeoutMs);
    channel.addEventListener("open", onOpen);
    channel.addEventListener("close", onClose);
    signal.addEventListener("abort", onClose);
  });
}

const PING = "\u0001";
const BYE = "\u0002";
const PING_MS = 1000;
const SILENCE_MS = 6000;

function closed(
  channel: RTCDataChannel,
  peer: RTCPeerConnection,
  signal: AbortSignal,
  heardAt: () => number,
  said: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    if (channel.readyState !== "open") return resolve();
    const check = () => {
      if (
        said() ||
        channel.readyState !== "open" ||
        Date.now() - heardAt() > SILENCE_MS
      )
        finish();
    };
    const lost = () => {
      const now = peer.connectionState;
      if (now === "disconnected" || now === "failed" || now === "closed")
        finish();
    };
    const timer = setInterval(() => {
      check();
      try {
        if (channel.readyState === "open") channel.send(PING);
      } catch {}
    }, PING_MS);
    const finish = () => {
      clearInterval(timer);
      channel.removeEventListener("close", finish);
      peer.removeEventListener("connectionstatechange", lost);
      signal.removeEventListener("abort", finish);
      document.removeEventListener("visibilitychange", check);
      resolve();
    };
    channel.addEventListener("close", finish);
    peer.addEventListener("connectionstatechange", lost);
    signal.addEventListener("abort", finish);
    document.addEventListener("visibilitychange", check);
  });
}

export function webrtcLink(
  role: Role,
  handshake: Handshake,
  env: Environment = browserEnvironment,
): Link {
  const messages = new Set<(message: string) => void>();
  const states = new Set<(state: LinkState) => void>();
  let state: LinkState = "idle";
  let channel: RTCDataChannel | null = null;
  let wanted = false;
  let running: AbortController | null = null;
  let windowStart = Date.now();
  let unwatchVisibility: (() => void) | null = null;
  let heardAt = Date.now();
  let said = false;

  const pollDelay = () => {
    const quiet = Date.now() - windowStart;
    if (quiet < FAST_POLL_WINDOW_MS) return POLL_MS;
    const steps =
      Math.floor((quiet - FAST_POLL_WINDOW_MS) / POLL_BACKOFF_STEP_MS) + 1;
    return Math.min(POLL_MS * 2 ** steps, MAX_POLL_MS);
  };
  const givenUp = () => Date.now() - windowStart >= IDLE_GIVE_UP_MS;

  const set = (next: LinkState) => {
    if (state === next) return;
    state = next;
    for (const listener of [...states]) listener(next);
  };

  const attach = (found: RTCDataChannel) => {
    found.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      heardAt = Date.now();
      if (event.data === PING) return;
      if (event.data === BYE) {
        said = true;
        return;
      }
      for (const listener of [...messages]) listener(event.data);
    });
  };

  const hostRound = async (signal: AbortSignal) => {
    const peer = env.createPeer();
    const id = env.newId();
    try {
      const made = peer.createDataChannel("remote");
      attach(made);
      await peer.setLocalDescription(await peer.createOffer());
      await gathered(peer, signal);
      const local = peer.localDescription;
      if (signal.aborted || !local) return;
      set("waiting");
      const posted = await handshake.put("offer", {
        id,
        description: { type: "offer", sdp: local.sdp },
      });
      const lifetime =
        pollDelay() === POLL_MS ? OFFER_LIFETIME_MS : SLOW_OFFER_LIFETIME_MS;
      const until = Date.now() + lifetime;
      while (posted && !signal.aborted && Date.now() < until) {
        await env.sleep(pollDelay(), signal);
        if (signal.aborted) return;
        const answer = await handshake.get("answer");
        if (!answer || answer.id !== id) continue;
        await peer.setRemoteDescription(answer.description);
        void handshake.remove("answer");
        void handshake.remove("offer");
        set("connecting");
        if (await opened(made, signal, CONNECT_GIVE_UP_MS)) {
          channel = made;
          heardAt = Date.now();
          said = false;
          set("connected");
          await closed(
            made,
            peer,
            signal,
            () => heardAt,
            () => said,
          );
        }
        return;
      }
      if (!signal.aborted) await handshake.remove("offer");
    } finally {
      channel = null;
      peer.close();
    }
  };

  const remoteRound = async (signal: AbortSignal, lastId: { v: string }) => {
    if (state !== "unreachable") set("waiting");
    if (signal.aborted) return;
    const offer = await handshake.get("offer");
    if (!offer || offer.id === lastId.v) {
      await env.sleep(pollDelay(), signal);
      return;
    }
    lastId.v = offer.id;
    set("connecting");
    const peer = env.createPeer();
    try {
      const incoming = new Promise<RTCDataChannel>((resolve) => {
        peer.addEventListener("datachannel", (event) => {
          attach(event.channel);
          resolve(event.channel);
        });
      });
      await peer.setRemoteDescription(offer.description);
      await peer.setLocalDescription(await peer.createAnswer());
      await gathered(peer, signal);
      const local = peer.localDescription;
      if (signal.aborted || !local) return;
      const posted = await handshake.put("answer", {
        id: offer.id,
        description: { type: "answer", sdp: local.sdp },
      });
      if (!posted) return;
      const found = await Promise.race([
        incoming,
        env.sleep(CONNECT_GIVE_UP_MS, signal).then(() => null),
      ]);
      if (found && (await opened(found, signal, CONNECT_GIVE_UP_MS))) {
        channel = found;
        heardAt = Date.now();
        said = false;
        set("connected");
        await closed(
          found,
          peer,
          signal,
          () => heardAt,
          () => said,
        );
      } else if (!signal.aborted) set("unreachable");
    } finally {
      channel = null;
      peer.close();
    }
  };

  const run = async (signal: AbortSignal) => {
    const lastId = { v: "" };
    while (!signal.aborted && !givenUp()) {
      try {
        if (role === "host") await hostRound(signal);
        else await remoteRound(signal, lastId);
      } catch {
        await env.sleep(pollDelay(), signal);
      }
      if (state === "connected" || state === "connecting")
        windowStart = Date.now();
      if (!signal.aborted && role === "host") set("waiting");
    }
    if (!signal.aborted) {
      if (running?.signal === signal) running = null;
      if (role === "host") void handshake.remove("offer");
      set("idle");
    }
  };

  const hiddenNow = () => env.visibility?.visible() === false;

  const begin = () => {
    if (running || !wanted || hiddenNow()) return;
    running = new AbortController();
    windowStart = Date.now();
    set("waiting");
    void run(running.signal);
  };

  const pause = () => {
    if (!running) return;
    running.abort();
    running = null;
    if (role === "host") void handshake.remove("offer");
    set("idle");
  };

  const visibilityChanged = () => {
    if (!wanted) return;
    if (!hiddenNow()) begin();
    else if (state !== "connected") pause();
  };

  return {
    connect() {
      wanted = true;
      unwatchVisibility ??= env.visibility?.onChange(visibilityChanged) ?? null;
      begin();
    },
    close() {
      try {
        if (channel?.readyState === "open") channel.send(BYE);
      } catch {}
      wanted = false;
      unwatchVisibility?.();
      unwatchVisibility = null;
      running?.abort();
      running = null;
      if (role === "host") void handshake.remove("offer");
      set("idle");
    },
    send(message) {
      if (channel?.readyState === "open") channel.send(message);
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
}
