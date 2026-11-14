import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const MAX_TOKEN_SECONDS = 15777000;

const b64url = (value) =>
  Buffer.from(
    typeof value === "string" ? value : JSON.stringify(value),
  ).toString("base64url");

export class TokenError extends Error {}

export function readPrivateKey(pem) {
  try {
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== "ec") throw new Error("not ec");
    return key;
  } catch {
    throw new TokenError(
      "That file is not a MusicKit private key (.p8 from the Apple Developer portal).",
    );
  }
}

export function signDeveloperToken({ teamId, keyId, privateKeyPem, now }) {
  const key = readPrivateKey(privateKeyPem);
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + MAX_TOKEN_SECONDS;
  const header = b64url({ alg: "ES256", kid: keyId });
  const payload = b64url({ iss: teamId, iat: issuedAt, exp: expiresAt });
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), {
    key,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return {
    token: `${header}.${payload}.${signature}`,
    expiresAt: new Date(expiresAt * 1000),
  };
}

export const USAGE =
  "usage: node scripts/apple-music-token.mjs <team-id> <key-id> <path-to-AuthKey.p8>";

export function run(args, { readFile, now }) {
  const [teamId, keyId, keyPath] = args;
  if (!teamId || !keyId || !keyPath) throw new TokenError(USAGE);
  let pem;
  try {
    pem = readFile(keyPath);
  } catch {
    throw new TokenError(`Cannot read the key file at ${keyPath}.`);
  }
  const { token, expiresAt } = signDeveloperToken({
    teamId,
    keyId,
    privateKeyPem: pem,
    now,
  });
  return [
    token,
    "",
    `Expires ${expiresAt.toISOString().slice(0, 10)}. Set it as VITE_APPLE_MUSIC_TOKEN locally and in Vercel, then rebuild.`,
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    console.log(
      run(process.argv.slice(2), {
        readFile: (path) => readFileSync(path, "utf8"),
        now: new Date(),
      }),
    );
  } catch (e) {
    console.error(e instanceof TokenError ? e.message : String(e));
    process.exitCode = 1;
  }
}
