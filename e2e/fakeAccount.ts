import type { Page, Route } from "@playwright/test";
import {
  analyseRide,
  readOutdoorRide,
  routeShape,
} from "../packages/core/src/index";

export interface AccountStart {
  settings?: Record<string, unknown>;
  settingsAt?: number;
  workouts?: Record<string, unknown>[];
  plans?: Record<string, unknown>[];
  rides?: Record<string, unknown>[];
  aiTools?: { clientId: string; name: string; lastUsedAt: number }[];
  days?: {
    date: string;
    load: number;
    fitness: number;
    fatigue: number;
    form: number;
  }[];
}

interface AccountRequest {
  method: string;
  url: string;
  body: string | null;
}

type AccountAnswer = { status: number; json: unknown };

const notWorkedOut = {
  status: 503,
  json: { error: "the fake account does not work this out" },
};

function parse(body: string | null): Record<string, unknown> {
  try {
    const value = JSON.parse(body ?? "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

export function accountStore(start: AccountStart = {}) {
  const at = start.settingsAt ?? 1;
  const settings = new Map<string, { value: unknown; at: number }>(
    Object.entries(start.settings ?? {}).map(([key, value]) => [
      key,
      { value, at },
    ]),
  );
  const workouts = new Map<string, Record<string, unknown>>(
    (start.workouts ?? []).map((w) => [String(w.id), w]),
  );
  const plans = new Map<string, Record<string, unknown>>(
    (start.plans ?? []).map((p) => [String(p.date), p]),
  );
  const rides = new Map<string, Record<string, unknown>>(
    (start.rides ?? []).map((r) => [String(r.id), r]),
  );
  let aiTools = [...(start.aiTools ?? [])];
  const rideLines = new Map<string, string[]>();
  const deleted: string[] = [];
  const unknown: string[] = [];
  let version = 0;

  const keepSetting = (change: Record<string, unknown>) =>
    settings.set(String(change.key), {
      value: change.value,
      at: typeof change.at === "number" ? change.at : at,
    });

  const keyed = (
    map: Map<string, Record<string, unknown>>,
    name: string,
    request: AccountRequest,
    url: URL,
    keyField: string,
  ): AccountAnswer => {
    if (request.method === "PUT") {
      const item = parse(request.body);
      map.set(String(item[keyField]), item);
      return { status: 200, json: { ok: true } };
    }
    if (request.method === "DELETE") {
      map.delete(url.searchParams.get("id") ?? "");
      return { status: 200, json: { ok: true } };
    }
    return { status: 200, json: { [name]: [...map.values()] } };
  };

  const ridesAnswer = (request: AccountRequest, url: URL): AccountAnswer => {
    if (request.method === "PUT") {
      const { lines, ...ride } = parse(request.body);
      if (Array.isArray(lines)) rideLines.set(String(ride.id), lines);
      version += 1;
      const outdoor = Array.isArray(lines)
        ? readOutdoorRide(lines.map(String))
        : null;
      const shape = outdoor ? routeShape(outdoor) : null;
      const summary =
        shape && typeof ride.summary === "object" && ride.summary !== null
          ? { ...ride.summary, routeShape: shape }
          : ride.summary;
      rides.set(String(ride.id), {
        ...ride,
        ...(summary === undefined ? {} : { summary }),
        version,
      });
      return { status: 200, json: { ok: true, version } };
    }
    if (request.method === "DELETE") {
      const id = url.searchParams.get("id") ?? "";
      rides.delete(id);
      rideLines.delete(id);
      deleted.push(id);
      return { status: 200, json: { ok: true } };
    }
    const stored = url.searchParams.get("stored");
    const wanted = url.searchParams.get("ride");
    const noRide = { status: 404, json: { error: "No such Ride." } };
    if (request.method === "GET" && stored) {
      const lines = rideLines.get(stored);
      return rides.has(stored) && lines
        ? { status: 200, json: { lines } }
        : noRide;
    }
    if (request.method === "GET" && wanted !== null) {
      const lines = rideLines.get(wanted);
      if (!rides.has(wanted) || !lines) return noRide;
      const analysis = analyseRide(lines);
      return {
        status: 200,
        json: { analysis, hasPower: analysis.ridden !== null },
      };
    }
    if (request.method === "GET" && url.searchParams.has("incomplete")) {
      return { status: 200, json: { incomplete: 0 } };
    }
    const ids = [...rides.keys()];
    const keys = [...url.searchParams.keys()];
    if (request.method === "GET" && url.searchParams.get("stored") === "") {
      return { status: 200, json: { ids, missing: [] } };
    }
    if (request.method === "GET" && keys.every((key) => key === "since")) {
      return {
        status: 200,
        json: {
          rides: [...rides.values()],
          deleted,
          cursor: null,
          ids,
          missing: [],
        },
      };
    }
    return notWorkedOut;
  };

  const dayOf = (ms: number, tz: number) =>
    new Date(ms - tz * 60_000).toISOString().slice(0, 10);

  const calendarAnswer = (url: URL): AccountAnswer => {
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    const tz = Number(url.searchParams.get("tz") ?? 0);
    const date = /^\d{4}-\d{2}-\d{2}$/;
    if (!date.test(from) || !date.test(to) || !Number.isFinite(tz)) {
      return { status: 400, json: { error: "Bad date range." } };
    }
    const inRange = (day: string) => day >= from && day <= to;
    return {
      status: 200,
      json: {
        rides: [...rides.values()]
          .filter((r) => inRange(dayOf(Number(r.startedAt), tz)))
          .map((r) => ({
            id: r.id,
            startedAt: r.startedAt,
            durationSeconds: r.durationSeconds,
            load: r.load,
            name: r.name,
            summary: r.summary,
          })),
        plans: [...plans.values()].filter((p) => inRange(String(p.date))),
      },
    };
  };

  return {
    answer(request: AccountRequest): AccountAnswer | "server" {
      const url = new URL(request.url);
      const path = url.pathname;
      if (path === "/api/handshake") return "server";
      if (path === "/api/me") {
        return { status: 200, json: { userId: "fake-user" } };
      }
      if (path === "/api/fitness") {
        return { status: 200, json: { days: start.days ?? [] } };
      }
      if (path === "/api/records-settings") {
        if (request.method === "PUT") {
          const change = parse(request.body);
          if (Array.isArray(change.settings)) {
            for (const c of change.settings) keepSetting(c);
            return { status: 200, json: { settings: change.settings } };
          }
          keepSetting(change);
          return { status: 200, json: {} };
        }
        return {
          status: 200,
          json: {
            settings: [...settings].map(([key, kept]) => ({
              key,
              value: kept.value,
              at: kept.at,
            })),
          },
        };
      }
      if (path === "/api/records-workouts") {
        return keyed(workouts, "workouts", request, url, "id");
      }
      if (path === "/api/records-plans") {
        return keyed(plans, "plans", request, url, "date");
      }
      if (path === "/api/records-rides") return ridesAnswer(request, url);
      if (path === "/api/calendar") return calendarAnswer(url);
      if (path === "/api/coach-debrief") return notWorkedOut;
      if (path === "/api/ai-tools" && request.method === "GET") {
        return { status: 200, json: { tools: aiTools } };
      }
      if (path === "/api/ai-tools" && request.method === "DELETE") {
        const id = url.searchParams.get("clientId");
        if (!aiTools.some((t) => t.clientId === id)) {
          return { status: 404, json: { error: "No such AI tool." } };
        }
        aiTools = aiTools.filter((t) => t.clientId !== id);
        return { status: 200, json: { ok: true } };
      }
      if (path === "/api/account" && request.method === "DELETE") {
        aiTools = [];
        settings.clear();
        workouts.clear();
        plans.clear();
        rides.clear();
        return { status: 200, json: { ok: true } };
      }
      const label = `${request.method} ${path}${url.search}`;
      unknown.push(label);
      return {
        status: 501,
        json: { error: `the fake account does not answer ${label}` },
      };
    },
    get unknown() {
      return unknown;
    },
  };
}

export const accountAddress = (url: URL) =>
  url.hostname === "127.0.0.1" && url.pathname.startsWith("/api/");

export function answerFrom(store: ReturnType<typeof accountStore>) {
  return (route: Route) => {
    const request = route.request();
    const answer = store.answer({
      method: request.method(),
      url: request.url(),
      body: request.postData(),
    });
    if (answer === "server") return route.fallback();
    return route.fulfill({ status: answer.status, json: answer.json });
  };
}

export async function answerAccount(page: Page, start: AccountStart = {}) {
  const store = accountStore(start);
  await page.route(accountAddress, answerFrom(store));
  return store;
}
