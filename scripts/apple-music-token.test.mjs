import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { describe, it } from "node:test";
import {
  MAX_TOKEN_SECONDS,
  run,
  TokenError,
  USAGE,
} from "./apple-music-token.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
});
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const now = new Date("2026-11-14T12:00:00Z");
const files = { "/keys/AuthKey.p8": pem, "/keys/rsa.p8": "not a key" };
const readFile = (path) => {
  const content = files[path];
  if (content === undefined) throw new Error("ENOENT");
  return content;
};
const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString());

describe("apple music developer token", () => {
  it("prints an ES256 token MusicKit accepts, valid for six months, with its expiry", () => {
    const out = run(["TEAM123", "KEY456", "/keys/AuthKey.p8"], {
      readFile,
      now,
    });
    const [token, , note] = out.split("\n");
    const [header, payload, signature] = token.split(".");
    assert.deepEqual(decode(header), { alg: "ES256", kid: "KEY456" });
    const claims = decode(payload);
    assert.equal(claims.iss, "TEAM123");
    assert.equal(claims.exp - claims.iat, MAX_TOKEN_SECONDS);
    assert.ok(
      verify(
        "sha256",
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      ),
    );
    assert.match(
      note,
      /^Expires 2027-05-1\d\. Set it as VITE_APPLE_MUSIC_TOKEN/,
    );
  });

  it("gives a plain one-line error for missing arguments, a missing file or a bad key", () => {
    const cases = [
      [["TEAM123", "KEY456"], USAGE],
      [["TEAM123", "KEY456", "/keys/missing.p8"], /Cannot read the key file/],
      [["TEAM123", "KEY456", "/keys/rsa.p8"], /not a MusicKit private key/],
    ];
    for (const [args, message] of cases) {
      assert.throws(
        () => run(args, { readFile, now }),
        (e) =>
          e instanceof TokenError &&
          !e.message.includes("\n") &&
          (typeof message === "string"
            ? e.message === message
            : message.test(e.message)),
      );
    }
  });
});
