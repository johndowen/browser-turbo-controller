import assert from "node:assert/strict";
import { test } from "node:test";
import recordsHandler from "../../api/records-rides.js";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "CREATE", rowCount: 0 });

const worker = (await import("./worker.js").catch(() => undefined))?.default;

const placeholder = "not-a-real-value";
type Env = Record<string, unknown>;
const assets = {
  async fetch(request: Request) {
    const path = new URL(request.url).pathname;
    if (path === "/app.js") return new Response("asset-js");
    return new Response("index-html");
  },
};
const withSecrets: Env = {
  DATABASE_URL: "postgres://reader@localhost:1/btc",
  CLERK_SECRET_KEY: placeholder,
  RIDE_FILE_STORE: "neon",
  ASSETS: assets,
};

const call = async (path: string, env: Env, init?: RequestInit) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const res = await worker.fetch(
    new Request(`https://btc.example${path}`, init),
    env,
  );
  const text = await res.text();
  return { status: res.status, text };
};

type Entry = {
  bivariant(
    q: {
      method: string;
      headers: Record<string, string>;
      query: Record<string, string>;
    },
    s: { status(s: number): unknown; json(b: unknown): void },
  ): Promise<void>;
}["bivariant"];
const vercelAs = async (
  token: string,
  handler: Entry,
  query: Record<string, string>,
) => {
  const saved = { ...process.env };
  process.env.DATABASE_URL = "postgres://reader@localhost:1/btc";
  process.env.CLERK_SECRET_KEY = placeholder;
  process.env.RIDE_FILE_STORE = "neon";
  const out = { status: 0, body: undefined as unknown };
  const res = {
    status(s: number) {
      out.status = s;
      return this;
    },
    json(b: unknown) {
      out.body = b;
    },
  };
  try {
    await handler(
      {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
        query,
      },
      res,
    );
  } finally {
    process.env = saved;
  }
  return out;
};

let worlds = 0;
process.env.NODE_ENV = "test";
const neonWorld = async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { generateKeyPairSync, createSign } = await import("node:crypto");
  const { gzipSync } = await import("node:zlib");
  const core = await import("@turbo/core");
  const { neonRideRecordsDb, neonRideResultsDb } = await import(
    "../../api/_lib/db.js"
  );
  const { chooseRideFileStore } = await import(
    "../../api/_lib/rideFileStore.js"
  );
  const { noPowerResult } = await import("../../api/_lib/rideResults.js");
  const pg = new PGlite();
  const parsers: Record<number, (v: string) => string> = {};
  for (let i = 1; i < 4000; i++) parsers[i] = (v) => v;
  const texts: string[] = [];
  const run = async (query: string, params: unknown[]) => {
    texts.push(query);
    const bound = params.map((p) =>
      typeof p === "string" && /^\\x[0-9a-f]+$/.test(p)
        ? new Uint8Array(Buffer.from(p.slice(2), "hex"))
        : p,
    );
    const r = await pg.query(query, bound, { rowMode: "array", parsers });
    return {
      rows: r.rows,
      fields: r.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })),
      command: query.trim().split(/\s+/)[0]?.toUpperCase(),
      rowCount: r.affectedRows ?? r.rows.length,
    };
  };
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const kid = `k${++worlds}`;
  const jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid,
    alg: "RS256",
    use: "sig",
  };
  const b64 = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const mint = (sub: string) => {
    const now = Math.floor(Date.now() / 1000);
    const head = b64({
      alg: "RS256",
      typ: "JWT",
      kid,
      cat: "cl_B7d4PD111AAA",
    });
    const body = b64({
      sub,
      iat: now - 10,
      nbf: now - 10,
      exp: now + 3600,
      iss: "https://clerk.example",
    });
    const sig = createSign("RSA-SHA256")
      .update(`${head}.${body}`)
      .sign(privateKey)
      .toString("base64url");
    return `${head}.${body}.${sig}`;
  };
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("clerk")) return Response.json({ keys: [jwk] });
    const body = JSON.parse(String(init?.body));
    if (Array.isArray(body.queries)) {
      const out = [];
      for (const q of body.queries) out.push(await run(q.query, q.params));
      return Response.json({ results: out });
    }
    return Response.json(await run(body.query, body.params));
  };
  const url = "postgres://reader@localhost:1/btc";
  const env: Env = {
    ...withSecrets,
    DATABASE_URL: url,
    CLERK_SECRET_KEY: placeholder,
  };
  const token = mint("u1");
  const api = async (path: string, init: RequestInit = {}) => {
    const r = await call(path, env, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
    });
    const body: Record<string, unknown> = JSON.parse(r.text);
    return { status: r.status, body };
  };
  const setFtp = (value: number, at: number) =>
    api("/api/records-settings", {
      method: "PUT",
      body: JSON.stringify({ key: "ftp", value, at }),
    });
  const recording = async (ftp: boolean) => {
    const files = core.memoryRideFileStore();
    let now = 1_700_000_000_000;
    const turbo = core.simulatedTurbo();
    const started = core.Ride.start({
      name: "Hard",
      text: "Hard\n-20m 100%",
      ftp: 250,
      turbo,
      heartRateStrap: core.simulatedHeartRateStrap(140),
      clock: { now: () => now },
      file: files.file("r"),
      id: "r",
    });
    if (!started.ok) throw new Error(started.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 1200; i++) {
      now += 1000;
      started.ride.tick();
    }
    started.ride.finish();
    const lines = await files.read("r");
    return ftp ? lines : lines.map((l) => l.replace(/"ftp":\d+,?/, ""));
  };
  const seed = async (id: string, lines: readonly string[], seq: number) => {
    const at = Date.now();
    await neonRideRecordsDb(url).putRecord("u1", {
      seq,
      id,
      startedAt: at - seq,
      durationSeconds: 1200,
      load: 10,
      source: "recorded",
      name: id,
      summary: null,
      version: 1,
      deleted: false,
      pointer: `u1/${id}`,
    });
    const store = chooseRideFileStore({
      RIDE_FILE_STORE: "neon",
      DATABASE_URL: url,
    });
    if (!store.ok) throw new Error("no store");
    await store.rideBlobs.put(`u1/${id}`, gzipSync(JSON.stringify(lines)));
    return at;
  };
  const storeComplete = async (id: string, at: number) =>
    neonRideResultsDb(url).putResult("u1", {
      ...noPowerResult(id, at, false, []),
      complete: true,
      lines: ["x"],
      drift: { ftp: null, samples: [], efforts: [] },
    });
  return {
    token,
    api,
    setFtp,
    recording,
    seed,
    storeComplete,
    texts,
    core,
    url,
  };
};

test("1436-S1 the worker counts a Ride without recording FTP as incomplete at the account FTP", async () => {
  const w = await neonWorld();
  await w.setFtp(276, 1000);
  const at = await w.seed("a", await w.recording(false), 1);
  await w.storeComplete("a", at);
  const r = await w.api("/api/records-rides?incomplete=1");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { incomplete: 1 });
});

test("1436-S2 the worker fills efforts at the account FTP and answers drift with them", async () => {
  const w = await neonWorld();
  await w.setFtp(276, 1000);
  const lines = await w.recording(false);
  const at = await w.seed("a", lines, 1);
  await w.storeComplete("a", at);
  const fill = await w.api("/api/records-rides?fill=1&limit=20", {
    method: "POST",
  });
  assert.deepEqual(fill.body, { ok: true, filled: 1 });
  const drift = await w.api("/api/records-rides?drift=1");
  assert.equal(drift.status, 200);
  const rides: { id: string; efforts: unknown }[] = drift.body.rides;
  assert.ok(Array.isArray(rides), "drift answers {rides}");
  const { neonRideResultsDb } = await import("../../api/_lib/db.js");
  const stored = await neonRideResultsDb(w.url).listResults("u1", {
    samples: false,
    drift: "efforts",
  });
  assert.equal(stored.find((x) => x.id === "a")?.drift?.effortsFtp, 276);
  assert.deepEqual(
    rides.find((x) => x.id === "a")?.efforts,
    w.core.findEfforts(w.core.foldRideFile(lines).samples, 276),
  );
});

test("1436-S3 the Vercel entry and the worker answer alike and read settings from rider_setting_records", async () => {
  const w = await neonWorld();
  await w.setFtp(276, 1000);
  const at = await w.seed("a", await w.recording(false), 1);
  await w.storeComplete("a", at);
  const viaWorker = await w.api("/api/records-rides?drift=1");
  w.texts.length = 0;
  const viaVercel = await vercelAs(w.token, recordsHandler, { drift: "1" });
  assert.equal(viaVercel.status, 200);
  assert.deepEqual(viaVercel.body, viaWorker.body);
  assert.ok(Array.isArray(viaWorker.body.rides));
  assert.ok(w.texts.some((t) => t.includes("rider_setting_records")));
  assert.ok(!w.texts.some((t) => /\brider_settings\b/.test(t)));
  const incompleteVercel = await vercelAs(w.token, recordsHandler, {
    incomplete: "1",
  });
  const incompleteWorker = await w.api("/api/records-rides?incomplete=1");
  assert.deepEqual(incompleteVercel.body, incompleteWorker.body);
  assert.deepEqual(incompleteWorker.body, { incomplete: 1 });
});

test("1436-S4 a changed account FTP counts every Ride without recording FTP", async () => {
  const w = await neonWorld();
  await w.setFtp(276, 1000);
  const fill = () =>
    w.api("/api/records-rides?fill=1&limit=20", { method: "POST" });
  const at = await w.seed("a", await w.recording(false), 1);
  await w.storeComplete("a", at);
  await w.seed("c", await w.recording(false), 2);
  await w.seed("d", await w.recording(true), 3);
  await fill();
  assert.deepEqual((await w.api("/api/records-rides?incomplete=1")).body, {
    incomplete: 0,
  });
  await w.setFtp(280, 2000);
  assert.deepEqual((await w.api("/api/records-rides?incomplete=1")).body, {
    incomplete: 2,
  });
});
