import assert from "node:assert/strict";
import { test } from "node:test";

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

let worlds = 0;
process.env.NODE_ENV = "test";
const neonWorld = async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { generateKeyPairSync, createSign } = await import("node:crypto");
  const { gzipSync } = await import("node:zlib");
  const { neonRideRecordsDb } = await import("../../api/_lib/db.js");
  const { chooseRideFileStore } = await import(
    "../../api/_lib/rideFileStore.js"
  );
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
  const outdoor = async (
    n: string,
    samples: readonly { ts: number; power: number; heartRate: number }[],
    seq: number,
  ) => {
    const at = 1_700_000_000_000 + seq * 86_400_000;
    const full = samples.map((s) => ({
      ts: at + s.ts,
      power: s.power,
      heartRate: s.heartRate,
      cadence: 80,
      speed: 8,
      distance: 0,
    }));
    const ride = {
      identity: n,
      startedAt: at,
      samples: full,
      summary: {
        durationSeconds: samples.length,
        distanceMeters: 0,
        elevationGain: 0,
        avgPower: 200,
        avgHeartRate: 130,
      },
      load: { method: "power", value: 50 },
    };
    const lines = [JSON.stringify({ type: "outdoor-ride", ts: at, ride })];
    const id = `outdoor:${n}`;
    await neonRideRecordsDb(url).putRecord("u1", {
      seq,
      id,
      startedAt: at,
      durationSeconds: samples.length,
      load: 10,
      source: "outdoor",
      name: n,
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
    return { id, at, lines };
  };
  return { api, setFtp, outdoor, url };
};

type Seg = readonly [number, number, number];
const ride = (segs: readonly Seg[]) => {
  const out: { ts: number; power: number; heartRate: number }[] = [];
  for (const [m, power, heartRate] of segs)
    for (let i = 0; i < m * 60; i++)
      out.push({ ts: out.length * 1000, power, heartRate });
  return out;
};
const reps = ride([
  [10, 150, 120],
  ...[165, 167, 169, 171].flatMap((h): Seg[] => [
    [6, 275, h],
    [2, 275, h],
    [4, 140, 130],
  ]),
]);

const fillAll = async (api: Awaited<ReturnType<typeof neonWorld>>["api"]) => {
  for (let i = 0; i < 50; i++) {
    const r = await api("/api/records-rides?fill=1&limit=20", {
      method: "POST",
    });
    if (r.body.filled === 0) return;
  }
};

test("1444-S5 a fill stores each Ride's durability figures and the answer is small", async () => {
  const w = await neonWorld();
  const { neonRideResultsDb } = await import("../../api/_lib/db.js");
  const { noPowerResult } = await import("../../api/_lib/rideResults.js");
  await w.setFtp(276, 1000);
  const a = await w.outdoor(
    "a",
    ride([
      [35, 200, 130],
      [25, 200, 136],
    ]),
    1,
  );
  const b = await w.outdoor("b", reps, 2);
  const old = await w.outdoor("c", ride([[30, 200, 130]]), 3);
  await neonRideResultsDb(w.url).putResult("u1", {
    ...noPowerResult(old.id, old.at, true, ["x"]),
    drift: { ftp: null, samples: [], efforts: [] },
  });
  const before = await w.api("/api/records-rides?incomplete=1");
  assert.deepEqual(before.body, { incomplete: 3 });
  await fillAll(w.api);
  assert.deepEqual((await w.api("/api/records-rides?incomplete=1")).body, {
    incomplete: 0,
  });
  const answer = await w.api("/api/records-rides?durability=1");
  const rides: unknown = answer.body.rides;
  assert.ok(Array.isArray(rides));
  const figure = (id: string): Record<string, unknown> | undefined =>
    rides.find((r: Record<string, unknown>) => r.id === id);
  assert.equal(figure(a.id)?.decoupling, 4.4);
  assert.deepEqual(figure(b.id)?.threshold, {
    reps: 4,
    minutes: 8,
    watts: 275,
    rise: 6,
  });
  const stored = await neonRideResultsDb(w.url).listResults("u1", {
    samples: false,
    drift: "efforts",
  });
  assert.equal(
    stored.find((r) => r.id === a.id)?.drift?.durability?.decoupling,
    4.4,
  );
  assert.equal(JSON.stringify(a.lines).includes("durability"), false);
});

test("1444-S5 the answer for 200 stored Rides is under 50 KB and holds no samples", async () => {
  const w = await neonWorld();
  const { neonRideResultsDb } = await import("../../api/_lib/db.js");
  const { noPowerResult } = await import("../../api/_lib/rideResults.js");
  await w.setFtp(276, 1000);
  const db = neonRideResultsDb(w.url);
  for (let i = 0; i < 200; i++)
    await db.putResult("u1", {
      ...noPowerResult(`r${i}`, 1_700_000_000_000 + i * 1000, false, ["x"]),
      drift: {
        ftp: 276,
        samples: [],
        efforts: [],
        durability: {
          decoupling: 4.4,
          threshold: { reps: 4, minutes: 8, watts: 275, rise: 6 },
        },
      },
    });
  const raw = await w.api("/api/records-rides?durability=1");
  assert.equal((raw.body.rides as unknown[]).length, 200);
  assert.ok(JSON.stringify(raw.body).length < 50_000);
  assert.ok(!JSON.stringify(raw.body).includes("samples"));
});

test("2198-S2 the worker answers 404 for a route added to a Ride the account lacks", async () => {
  const w = await neonWorld();
  const r = await w.api("/api/records-rides?route=nope", {
    method: "POST",
    body: JSON.stringify({
      line: JSON.stringify({
        type: "outdoor-route",
        ts: 1,
        points: [[1, 51.5, -0.1]],
      }),
    }),
  });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "No such Ride." });
});
