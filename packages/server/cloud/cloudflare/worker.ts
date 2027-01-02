import { createClerkClient } from "@clerk/backend";
import { handleHandshake } from "@turbo/core";
import { handleDeleteAccount } from "../../api/_lib/account.js";
import { aiToolGate, handleAiTools } from "../../api/_lib/aiTools.js";
import {
  clerkAppName,
  clerkAuth,
  clerkOAuthAuth,
} from "../../api/_lib/auth.js";
import { handleCalendarRange } from "../../api/_lib/calendarRange.js";
import { handleFitness } from "../../api/_lib/dailyFitness.js";
import {
  neonAccountDb,
  neonAiDailyDb,
  neonAiPlansDb,
  neonAiToolsDb,
  neonAiWorkoutsDb,
  neonDailyFitnessDb,
  neonDb,
  neonPlanRecordsDb,
  neonRideRecordsDb,
  neonRideResultsDb,
  neonRideSettingsDb,
  neonSettingRecordsDb,
  neonSettingsDb,
  neonWorkoutRecordsDb,
} from "../../api/_lib/db.js";
import { readMeter, useMeter } from "../../api/_lib/dbMeter.js";
import { handleIntervalsCalendar } from "../../api/_lib/intervalsCalendar.js";
import { handleMcp } from "../../api/_lib/mcp.js";
import { balanceTools } from "../../api/_lib/mcpBalance.js";
import { coachingTools } from "../../api/_lib/mcpCoaching.js";
import { evidenceTools } from "../../api/_lib/mcpEvidence.js";
import { fitnessTools } from "../../api/_lib/mcpFitness.js";
import { forecastTools } from "../../api/_lib/mcpForecast.js";
import { insightsTools } from "../../api/_lib/mcpInsights.js";
import { planAddTools, planEditTools } from "../../api/_lib/mcpPlanAdd.js";
import { profileTools } from "../../api/_lib/mcpProfile.js";
import { rideTools } from "../../api/_lib/mcpRides.js";
import { seasonTools } from "../../api/_lib/mcpSeason.js";
import { streamTools } from "../../api/_lib/mcpStreams.js";
import { trainingProfileTools } from "../../api/_lib/mcpTrainingProfile.js";
import {
  workoutAddTools,
  workoutEditTools,
} from "../../api/_lib/mcpWorkoutAdd.js";
import { workoutTools } from "../../api/_lib/mcpWorkouts.js";
import { whoAmI } from "../../api/_lib/me.js";
import { handlePlanRecords } from "../../api/_lib/planRecords.js";
import { chooseRideFileStore } from "../../api/_lib/rideFileStore.js";
import { handleRideRecords } from "../../api/_lib/rideRecords.js";
import { handleSettingRecords } from "../../api/_lib/settingRecords.js";
import { tokenCrypto } from "../../api/_lib/tokenCrypto.js";
import { handleWorkoutRecords } from "../../api/_lib/workoutRecords.js";
import { callLimiter } from "./callLimiter.js";
import { neonMessageStore } from "./handshakeStore.js";

type Env = {
  DATABASE_URL?: string;
  CLERK_SECRET_KEY?: string;
  RIDE_FILE_STORE?: string;
  TOKEN_KEYS?: string;
  CLERK_FRONTEND_API?: string;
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
        bests: url.searchParams.get("bests") ?? undefined,
        bands: url.searchParams.get("bands") ?? undefined,
        drift: url.searchParams.get("drift") ?? undefined,
        durability: url.searchParams.get("durability") ?? undefined,
        rideBests: url.searchParams.get("rideBests") ?? undefined,
        ride: url.searchParams.get("ride") ?? undefined,
        stored: url.searchParams.get("stored") ?? undefined,
        route: url.searchParams.get("route") ?? undefined,
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined,
        fill: url.searchParams.get("fill") ?? undefined,
        incomplete: url.searchParams.get("incomplete") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
      },
      body: await readBody(request),
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      db: neonRideRecordsDb(databaseUrl),
      blobs: store.rideBlobs,
      daily: neonDailyFitnessDb(databaseUrl),
      results: neonRideResultsDb(databaseUrl),
      settings: neonRideSettingsDb(databaseUrl),
    },
  );
  return json(status, body);
};

const withReadBytes = async (
  request: Request,
  run: () => Promise<Response>,
): Promise<Response> => {
  const meter = readMeter();
  useMeter(meter);
  const res = await run();
  const out = new Response(res.body, res);
  out.headers.set("x-db-read-bytes", String(meter.bytes));
  console.log(
    JSON.stringify({
      answer: new URL(request.url).pathname,
      method: request.method,
      status: res.status,
      dbReadBytes: meter.bytes,
    }),
  );
  return out;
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
    ctx?: { waitUntil(p: Promise<unknown>): void },
  ) => Promise<Response>
> = {
  "/api/mcp": (request, env, secretKey, databaseUrl, ctx) => {
    const intervalsSend = {
      crypto: env.TOKEN_KEYS ? tokenCrypto(env.TOKEN_KEYS) : undefined,
      fetch,
      later: (p: Promise<unknown>) => ctx?.waitUntil(p),
      plans: neonPlanRecordsDb(databaseUrl),
    };
    return handleMcp(request, {
      verify: clerkOAuthAuth(secretKey).verify,
      allow: aiToolGate(
        neonAiToolsDb(databaseUrl),
        clerkAppName(secretKey),
        () => Date.now(),
      ),
      tools: [
        ...coachingTools(),
        ...rideTools(
          neonRideRecordsDb(databaseUrl),
          neonRideResultsDb(databaseUrl),
        ),
        ...streamTools(
          neonRideResultsDb(databaseUrl),
          neonRideRecordsDb(databaseUrl),
          neonAiDailyDb(databaseUrl),
          () => Date.now(),
        ),
        ...fitnessTools(
          neonDailyFitnessDb(databaseUrl),
          neonRideResultsDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
        ),
        ...profileTools(
          neonRideResultsDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          () => Date.now(),
        ),
        ...seasonTools(neonRideSettingsDb(databaseUrl), () => Date.now()),
        ...evidenceTools(
          neonRideResultsDb(databaseUrl),
          neonDailyFitnessDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          () => Date.now(),
        ),
        ...balanceTools(
          neonRideResultsDb(databaseUrl),
          neonDailyFitnessDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
          () => Date.now(),
        ),
        ...insightsTools(
          neonRideResultsDb(databaseUrl),
          neonDailyFitnessDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
          () => Date.now(),
        ),
        ...forecastTools(
          neonDailyFitnessDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
          () => Date.now(),
        ),
        ...workoutTools(
          neonWorkoutRecordsDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
        ),
        ...workoutAddTools(
          neonAiWorkoutsDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          neonAiToolsDb(databaseUrl),
          () => Date.now(),
          () => crypto.randomUUID(),
        ),
        ...workoutEditTools(
          neonAiWorkoutsDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          () => Date.now(),
        ),
        ...planAddTools(
          neonAiPlansDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
          neonWorkoutRecordsDb(databaseUrl),
          neonRideRecordsDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          neonAiToolsDb(databaseUrl),
          () => Date.now(),
          intervalsSend,
        ),
        ...planEditTools(
          neonAiPlansDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
          neonWorkoutRecordsDb(databaseUrl),
          neonRideRecordsDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          () => Date.now(),
          intervalsSend,
        ),
        ...trainingProfileTools(
          neonRideResultsDb(databaseUrl),
          neonDailyFitnessDb(databaseUrl),
          neonRideSettingsDb(databaseUrl),
          neonPlanRecordsDb(databaseUrl),
          () => Date.now(),
        ),
      ],
    });
  },
  "/api/ai-tools": async (request, _env, secretKey, databaseUrl) => {
    const { status, body } = await handleAiTools(
      {
        method: request.method,
        authorization: authorization(request),
        query: { clientId: param(request, "clientId") },
      },
      { auth: clerkAuth(secretKey), db: neonAiToolsDb(databaseUrl) },
    );
    return json(status, body);
  },
  "/api/me": (request, _env, secretKey, databaseUrl) =>
    withReadBytes(request, () => me(request, secretKey, databaseUrl)),
  "/api/records-rides": (request, env, secretKey, databaseUrl) =>
    withReadBytes(request, () =>
      recordsRides(request, env, secretKey, databaseUrl),
    ),
  "/api/account": (request, env, secretKey, databaseUrl) =>
    withReadBytes(request, () => account(request, env, secretKey, databaseUrl)),
  "/api/calendar": (request, _env, secretKey, databaseUrl) =>
    withReadBytes(request, async () => {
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
    }),
  "/api/fitness": (request, _env, secretKey, databaseUrl) =>
    withReadBytes(request, async () => {
      const { status, body } = await handleFitness(
        {
          method: request.method,
          authorization: authorization(request),
          query: {
            from: param(request, "from"),
            to: param(request, "to"),
          },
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
    }),
  "/api/records-plans": (request, env, secretKey, databaseUrl, ctx) =>
    withReadBytes(request, async () => {
      const { status, body } = await handlePlanRecords(
        {
          method: request.method,
          authorization: authorization(request),
          query: { id: param(request, "id"), plan: param(request, "plan") },
          body: await readBody(request),
          now: Date.now(),
        },
        {
          auth: clerkAuth(secretKey),
          db: neonPlanRecordsDb(databaseUrl),
          rides: neonRideRecordsDb(databaseUrl),
          settings: neonRideSettingsDb(databaseUrl),
          crypto: env.TOKEN_KEYS ? tokenCrypto(env.TOKEN_KEYS) : undefined,
          fetch: (input, init) => fetch(input, init),
          later: (p) => ctx?.waitUntil(p),
        },
      );
      return json(status, body);
    }),
  "/api/records-workouts": (request, _env, secretKey, databaseUrl) =>
    withReadBytes(request, async () => {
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
    }),
  "/api/intervals-calendar": (request, env, secretKey, databaseUrl) =>
    withReadBytes(request, async () => {
      const { status, body } = await handleIntervalsCalendar(
        {
          method: request.method,
          authorization: authorization(request),
          query: { tz: param(request, "tz") },
          now: Date.now(),
        },
        {
          auth: clerkAuth(secretKey),
          crypto: env.TOKEN_KEYS ? tokenCrypto(env.TOKEN_KEYS) : undefined,
          settings: neonRideSettingsDb(databaseUrl),
          plans: neonPlanRecordsDb(databaseUrl),
          rides: neonRideRecordsDb(databaseUrl),
          fetch: (input, init) => fetch(input, init),
        },
      );
      return json(status, body);
    }),
  "/api/records-settings": (request, env, secretKey, databaseUrl) =>
    withReadBytes(request, async () => {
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
    }),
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

const limiter = callLimiter();

const limitFor = (url: URL): number | undefined => {
  if (
    url.pathname === "/api/records-rides" &&
    url.searchParams.has("rideBests")
  )
    return 4;
  if (url.pathname === "/api/calendar") return 10;
  return undefined;
};

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx?: { waitUntil(p: Promise<unknown>): void },
  ): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    if (
      pathname === "/.well-known/oauth-protected-resource" ||
      pathname === "/.well-known/oauth-protected-resource/api/mcp"
    ) {
      if (request.method !== "GET")
        return json(405, { error: "Method not allowed." });
      if (!env.CLERK_FRONTEND_API)
        return json(503, { error: "Accounts are not set up." });
      return json(200, {
        resource: `${url.origin}/api/mcp`,
        authorization_servers: [env.CLERK_FRONTEND_API],
        bearer_methods_supported: ["header"],
      });
    }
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
    const limit = limitFor(url);
    const rider = authorization(request);
    if (limit !== undefined && rider !== undefined) {
      const answer = `${url.pathname}${url.search}`;
      const verdict = limiter.check(rider, answer, limit, Date.now());
      if (verdict.log)
        console.log(JSON.stringify({ tooManyRequests: url.pathname }));
      if (!verdict.allowed) return json(429, { error: "Too many requests" });
    }
    return route(request, env, secretKey, databaseUrl, ctx);
  },
};
