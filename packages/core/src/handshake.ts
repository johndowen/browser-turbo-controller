export const HANDSHAKE_TTL_SECONDS = 60;
export const HANDSHAKE_MAX_CHARACTERS = 8192;

export interface MessageStore {
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
  get(key: string): Promise<string | null>;
  delete(key: string): Promise<void>;
}

export type HandshakeSlot = "offer" | "answer";

export interface HandshakeRequest {
  readonly method: string;
  readonly key: string | null;
  readonly slot: string | null;
  readonly body: string;
}

export interface HandshakeResponse {
  readonly status: number;
  readonly body: string;
}

export interface ConnectionDetails {
  readonly id: string;
  readonly description: { readonly type: HandshakeSlot; readonly sdp: string };
}

const KEY_PATTERN = /^[0-9a-f]{64}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const reply = (status: number, body = ""): HandshakeResponse => ({
  status,
  body,
});

const isSlot = (value: string | null): value is HandshakeSlot =>
  value === "offer" || value === "answer";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function parseConnectionDetails(
  text: string,
  slot: HandshakeSlot,
): ConnectionDetails | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const { id, description } = parsed;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) return null;
  if (!isRecord(description)) return null;
  const { type, sdp } = description;
  if (type !== slot || typeof sdp !== "string" || sdp.length === 0) return null;
  return { id, description: { type: slot, sdp } };
}

export async function handleHandshake(
  store: MessageStore,
  request: HandshakeRequest,
): Promise<HandshakeResponse> {
  if (request.key === null || !KEY_PATTERN.test(request.key))
    return reply(400, "Bad pairing key");
  if (!isSlot(request.slot)) return reply(400, "Bad slot");
  const storeKey = `handshake:${request.key}:${request.slot}`;
  switch (request.method) {
    case "GET": {
      const found = await store.get(storeKey);
      return found === null ? reply(404) : reply(200, found);
    }
    case "DELETE":
      await store.delete(storeKey);
      return reply(204);
    case "PUT": {
      if (request.body.length > HANDSHAKE_MAX_CHARACTERS)
        return reply(413, "Too large");
      const details = parseConnectionDetails(request.body, request.slot);
      if (!details) return reply(400, "Not connection details");
      await store.put(storeKey, JSON.stringify(details), HANDSHAKE_TTL_SECONDS);
      return reply(204);
    }
    default:
      return reply(405);
  }
}

export function memoryMessageStore(now: () => number): MessageStore {
  const entries = new Map<string, { value: string; expires: number }>();
  return {
    async put(key, value, ttlSeconds) {
      entries.set(key, { value, expires: now() + ttlSeconds * 1000 });
    },
    async get(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expires <= now()) {
        entries.delete(key);
        return null;
      }
      return entry.value;
    },
    async delete(key) {
      entries.delete(key);
    },
  };
}
