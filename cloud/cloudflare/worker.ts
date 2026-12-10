import { createClerkClient } from "@clerk/backend";
import { handleDeleteAccount } from "../../api/_lib/account.js";
import { clerkAuth } from "../../api/_lib/auth.js";
import { handleCalendarRange } from "../../api/_lib/calendarRange.js";
import { handleFitness } from "../../api/_lib/dailyFitness.js";
import {
  neonAccountDb,
  neonDailyFitnessDb,
  neonDb,
  neonPlanRecordsDb,
  neonPlansDb,
  neonRideRecordsDb,
  neonRidesDb,
  neonSettingRecordsDb,
  neonSettingsDb,
  neonWorkoutRecordsDb,
  neonWorkoutsDb,
} from "../../api/_lib/db.js";
import { whoAmI } from "../../api/_lib/me.js";
import { handlePlanRecords } from "../../api/_lib/planRecords.js";
import { chooseRideFileStore } from "../../api/_lib/rideFileStore.js";
import { handleRideRecords } from "../../api/_lib/rideRecords.js";
import { handlePurgeRideFiles } from "../../api/_lib/rides.js";
import { handleSettingRecords } from "../../api/_lib/settingRecords.js";
import { tokenCrypto } from "../../api/_lib/tokenCrypto.js";
import { handleWorkoutRecords } from "../../api/_lib/workoutRecords.js";
import { handlePurge } from "../../api/_lib/workouts.js";
import { handleHandshake } from "../../packages/core/src/handshake.js";
import { neonMessageStore } from "./handshakeStore.js";

type Env = {
  DATABASE_URL?: string;
  CLERK_SECRET_KEY?: string;
  RIDE_FILE_STORE?: string;
  TOKEN_KEYS?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const authorization = (request: Request) =>
  request.headers.get("authorization") ?? undefined;

const readBody = async (request: Request): Promise<unknown> => {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const text = await request.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const me = async (request: Request, secretKey: string, databaseUrl: string) => {
  const { status, body } = await whoAmI(authorization(request), {
    auth: clerkAuth(secretKey),
    db: neonDb(databaseUrl),
  });
  return json(status, body);
};

const recordsRides = async (
  request: Request,
  env: Env,
  secretKey: string,
  databaseUrl: string,
) => {
  const store = chooseRideFileStore({
    RIDE_FILE_STORE: env.RIDE_FILE_STORE,
    DATABASE_URL: databaseUrl,
  });
  if (!store.ok) return json(store.status, store.body);
  const url = new URL(request.url);
  const { status, body } = await handleRideRecords(
    {
      method: request.method,
      authorization: authorization(request),
      query: {
        id: url.searchParams.get("id") ?? undefined,
        since: url.searchParams.get("since") ?? undefined,
      },
      body: await readBody(request),
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      db: neonRideRecordsDb(databaseUrl),
      blobs: store.rideBlobs,
      daily: neonDailyFitnessDb(databaseUrl),
    },
  );
  return json(status, body);
};

const isNotFound = (e: unknown) =>
  typeof e === "object" && e !== null && "status" in e && e.status === 404;

const account = async (
  request: Request,
  env: Env,
  secretKey: string,
  databaseUrl: string,
) => {
  const store = chooseRideFileStore({
    RIDE_FILE_STORE: env.RIDE_FILE_STORE,
    DATABASE_URL: databaseUrl,
  });
  if (!store.ok) return json(store.status, store.body);
  const clerk = createClerkClient({ secretKey });
  const { status, body } = await handleDeleteAccount(
    {
      method: request.method,
      authorization: authorization(request),
    },
    {
      auth: clerkAuth(secretKey),
      db: neonAccountDb(databaseUrl),
      blobs: store.accountBlobs,
      identities: {
        async deleteUser(userId) {
          try {
            await clerk.users.deleteUser(userId);
          } catch (e) {
            if (!isNotFound(e)) throw e;
          }
        },
      },
    },
  );
  return json(status, body);
};

const param = (request: Request, name: string) =>
  new URL(request.url).searchParams.get(name) ?? undefined;

const routes: Record<
  string,
  (
    request: Request,
    env: Env,
    secretKey: string,
    databaseUrl: string,
  ) => Promise<Response>
> = {
  "/api/me": (request, _env, secretKey, databaseUrl) =>
    me(request, secretKey, databaseUrl),
  "/api/records-rides": recordsRides,
  "/api/account": account,
  "/api/calendar": async (request, _env, secretKey, databaseUrl) => {
    const { status, body } = await handleCalendarRange(
      {
        method: request.method,
        authorization: authorization(request),
        query: {
          from: param(request, "from"),
          to: param(request, "to"),
          tz: param(request, "tz"),
        },
        now: Date.now(),
      },
      {
        auth: clerkAuth(secretKey),
        rides: neonRideRecordsDb(databaseUrl),
        plans: neonPlanRecordsDb(databaseUrl),
        daily: neonDailyFitnessDb(databaseUrl),
      },
    );
    return json(status, body);
  },
  "/api/fitness": async (request, _env, secretKey, databaseUrl) => {
    const { status, body } = await handleFitness(
      {
        method: request.method,
        authorization: authorization(request),
        query: { from: param(request, "from"), to: param(request, "to") },
        now: Date.now(),
      },
      {
        auth: clerkAuth(secretKey),
        daily: neonDailyFitnessDb(databaseUrl),
        rides: neonRideRecordsDb(databaseUrl),
        plans: neonPlanRecordsDb(databaseUrl),
        settings: neonSettingRecordsDb(databaseUrl),
        legacySettings: neonSettingsDb(databaseUrl),
      },
    );
    return json(status, body);
  },
  "/api/records-plans": async (request, _env, secretKey, databaseUrl) => {
    const { status, body } = await handlePlanRecords(
      {
        method: request.method,
        authorization: authorization(request),
        query: { id: param(request, "id") },
        body: await readBody(request),
        now: Date.now(),
      },
      { auth: clerkAuth(secretKey), db: neonPlanRecordsDb(databaseUrl) },
    );
    return json(status, body);
  },
  "/api/records-workouts": async (request, _env, secretKey, databaseUrl) => {
    const { status, body } = await handleWorkoutRecords(
      {
        method: request.method,
        authorization: authorization(request),
        query: { id: param(request, "id") },
        body: await readBody(request),
        now: Date.now(),
      },
      { auth: clerkAuth(secretKey), db: neonWorkoutRecordsDb(databaseUrl) },
    );
    return json(status, body);
  },
  "/api/records-settings": async (request, env, secretKey, databaseUrl) => {
    const { status, body } = await handleSettingRecords(
      {
        method: request.method,
        authorization: authorization(request),
        body: await readBody(request),
        now: Date.now(),
      },
      {
        auth: clerkAuth(secretKey),
        db: neonSettingRecordsDb(databaseUrl),
        ...(env.TOKEN_KEYS && { crypto: tokenCrypto(env.TOKEN_KEYS) }),
      },
    );
    return json(status, body);
  },
};

const handshake = async (request: Request, databaseUrl: string) => {
  const url = new URL(request.url);
  const result = await handleHandshake(neonMessageStore(databaseUrl), {
    method: request.method,
    key: url.searchParams.get("key"),
    slot: url.searchParams.get("slot"),
    body: request.method === "PUT" ? await request.text() : "",
  });
  return new Response(result.status === 204 ? null : result.body, {
    status: result.status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
};

const runPurge = async (cron: string, env: Env) => {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) return;
  const secret = crypto.randomUUID();
  const authorization = `Bearer ${secret}`;
  if (cron === "17 3 * * *") {
    const workouts = neonWorkoutsDb(databaseUrl);
    const plans = neonPlansDb(databaseUrl);
    await handlePurge(
      { authorization, now: Date.now() },
      {
        db: {
          ...workouts,
          purgeMarkers: async (before) =>
            (await workouts.purgeMarkers(before)) +
            (await plans.purgePlanMarkers(before)),
        },
        secret,
      },
    );
    await neonMessageStore(databaseUrl).purgeExpired();
  } else if (cron === "47 3 * * *") {
    const store = chooseRideFileStore({
      RIDE_FILE_STORE: env.RIDE_FILE_STORE,
      DATABASE_URL: databaseUrl,
    });
    if (!store.ok) return;
    await handlePurgeRideFiles(
      { authorization, now: Date.now() },
      { db: neonRidesDb(databaseUrl), blobs: store.rideBlobs, secret },
    );
  }
};

export default {
  async scheduled(event: { cron: string }, env: Env): Promise<void> {
    await runPurge(event.cron, env);
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (pathname === "/api/handshake") {
      if (!env.DATABASE_URL)
        return json(503, { error: "Accounts are not set up." });
      return handshake(request, env.DATABASE_URL);
    }
    const route = Object.hasOwn(routes, pathname)
      ? routes[pathname]
      : undefined;
    if (!route) return json(404, { error: "Not found." });
    const secretKey = env.CLERK_SECRET_KEY;
    const databaseUrl = env.DATABASE_URL;
    if (!secretKey || !databaseUrl)
      return json(503, { error: "Accounts are not set up." });
    return route(request, env, secretKey, databaseUrl);
  },
};
