const HOST_KEY = "remote-pairing";
const CONFIRMED_KEY = "remote-pairing-confirmed";
const REMOTE_KEY = "remote-paired-host";
const SECRET_PATTERN = /^[0-9a-f]{32}$/;

export interface PairingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const browserStorage = (): PairingStorage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export const isSecret = (value: unknown): value is string =>
  typeof value === "string" && SECRET_PATTERN.test(value);

export function newSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function handshakeKey(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`remote-handshake:${secret}`),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function pairingLink(page: string, secret: string): string {
  return `${new URL("remote.html", page).href}#${secret}`;
}

export function secretFromFragment(hash: string): string | null {
  const candidate = hash.startsWith("#") ? hash.slice(1) : hash;
  return isSecret(candidate) ? candidate : null;
}

function pairingStore(key: string, storage: () => PairingStorage | null) {
  return {
    read(): string | null {
      try {
        const value = storage()?.getItem(key) ?? null;
        return isSecret(value) ? value : null;
      } catch {
        return null;
      }
    },
    write(secret: string): void {
      try {
        storage()?.setItem(key, secret);
      } catch {}
    },
    clear(): void {
      try {
        storage()?.removeItem(key);
      } catch {}
    },
  };
}

export const hostPairing = (storage = browserStorage) =>
  pairingStore(HOST_KEY, storage);

export const hostConfirmed = (storage = browserStorage) =>
  pairingStore(CONFIRMED_KEY, storage);

export const remotePairing = (storage = browserStorage) =>
  pairingStore(REMOTE_KEY, storage);
