import { clerkAuth } from "../../api/_lib/auth.js";
import {
  neonDailyFitnessDb,
  neonDb,
  neonRideRecordsDb,
} from "../../api/_lib/db.js";
import { whoAmI } from "../../api/_lib/me.js";
import { chooseRideFileStore } from "../../api/_lib/rideFileStore.js";
import { handleRideRecords } from "../../api/_lib/rideRecords.js";

type Env = {
  DATABASE_URL?: string;
  CLERK_SECRET_KEY?: string;
  RIDE_FILE_STORE?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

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
  const { status, body } = await whoAmI(
    request.headers.get("authorization") ?? undefined,
    { auth: clerkAuth(secretKey), db: neonDb(databaseUrl) },
  );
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
      authorization: request.headers.get("authorization") ?? undefined,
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (pathname !== "/api/me" && pathname !== "/api/records-rides")
      return json(404, { error: "Not found." });
    const secretKey = env.CLERK_SECRET_KEY;
    const databaseUrl = env.DATABASE_URL;
    if (!secretKey || !databaseUrl)
      return json(503, { error: "Accounts are not set up." });
    return pathname === "/api/me"
      ? me(request, secretKey, databaseUrl)
      : recordsRides(request, env, secretKey, databaseUrl);
  },
};
