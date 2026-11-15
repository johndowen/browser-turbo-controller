import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface TokenCrypto {
  readonly currentVersion: number;
  encrypt(plain: string): string;
  decrypt(stored: string): string;
  versionOf(stored: string): number | null;
}

const ALGORITHM = "aes-256-gcm";

export function parseKeyring(keys: string): Map<number, Buffer> {
  const ring = new Map<number, Buffer>();
  for (const part of keys.split(",")) {
    const m = /^\s*(\d+):([A-Za-z0-9+/=_-]+)\s*$/.exec(part);
    const key = m?.[2] ? Buffer.from(m[2], "base64") : null;
    if (!m?.[1] || !key || key.length !== 32)
      throw new Error("TOKEN_KEYS must be version:base64 of 32 bytes");
    ring.set(Number(m[1]), key);
  }
  if (ring.size === 0) throw new Error("TOKEN_KEYS is empty");
  return ring;
}

export function tokenCrypto(keys: string): TokenCrypto {
  const ring = parseKeyring(keys);
  const currentVersion = Math.max(...ring.keys());
  const versionOf = (stored: string) => {
    const m = /^v(\d+)\./.exec(stored);
    return m?.[1] ? Number(m[1]) : null;
  };
  return {
    currentVersion,
    versionOf,
    encrypt(plain) {
      const key = ring.get(currentVersion);
      if (!key) throw new Error("no current key");
      const iv = randomBytes(12);
      const cipher = createCipheriv(ALGORITHM, key, iv);
      const body = Buffer.concat([
        cipher.update(plain, "utf8"),
        cipher.final(),
      ]);
      return `v${currentVersion}.${iv.toString("base64url")}.${Buffer.concat([body, cipher.getAuthTag()]).toString("base64url")}`;
    },
    decrypt(stored) {
      const [, v, ivText, bodyText] =
        /^v(\d+)\.([^.]+)\.([^.]+)$/.exec(stored) ?? [];
      const key = v ? ring.get(Number(v)) : undefined;
      if (!key || !ivText || !bodyText) throw new Error("unreadable token");
      const all = Buffer.from(bodyText, "base64url");
      const decipher = createDecipheriv(
        ALGORITHM,
        key,
        Buffer.from(ivText, "base64url"),
      );
      decipher.setAuthTag(all.subarray(all.length - 16));
      return Buffer.concat([
        decipher.update(all.subarray(0, all.length - 16)),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}
