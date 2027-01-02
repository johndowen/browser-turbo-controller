import { intervalsWorkoutText, parseWorkout } from "@turbo/core";
import type { Auth } from "./auth.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { RideRecordsDb } from "./rideRecords.js";
import type { SettingsDb } from "./settings.js";
import type { TokenCrypto } from "./tokenCrypto.js";
import type { Reply } from "./workouts.js";

const refused = { status: 401, body: { error: "Sign in required." } };
const DAY = 86_400_000;

function connection(stored: unknown, crypto: TokenCrypto | undefined) {
  const none = { athleteId: "", apiKey: "" };
  if (typeof stored !== "string" || !crypto) return none;
  try {
    const c: unknown = JSON.parse(crypto.decrypt(stored));
    if (typeof c !== "object" || c === null) return none;
    const athleteId = "athleteId" in c ? c.athleteId : "";
    const apiKey = "apiKey" in c ? c.apiKey : "";
    return {
      athleteId: typeof athleteId === "string" ? athleteId : "",
      apiKey: typeof apiKey === "string" ? apiKey : "",
    };
  } catch {
    return none;
  }
}

export async function handleIntervalsCalendar(
  request: {
    method: string;
    authorization: string | undefined;
    query: { tz?: string };
    now: number;
  },
  deps: {
    auth: Auth;
    crypto: TokenCrypto | undefined;
    settings: Pick<SettingsDb, "allSettings">;
    plans: Pick<PlanRecordsDb, "list" | "markSent">;
    rides: RideRecordsDb;
    fetch: typeof fetch;
  },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const method = request.method;
  if (method !== "POST" && method !== "GET" && method !== "DELETE")
    return { status: 405, body: { error: "Not allowed." } };
  const tzRaw = Number(request.query.tz ?? 0);
  const tz = Number.isFinite(tzRaw) ? tzRaw : 0;
  const all = await deps.settings.allSettings(identity.userId);
  if (method === "POST" && all.intervalsCalendar?.value !== true)
    return { status: 409, body: { error: "Sending to intervals.icu is off." } };
  const { athleteId, apiKey } = connection(all.intervals?.value, deps.crypto);
  if (method !== "GET" && (!athleteId || !apiKey))
    return { status: 409, body: { error: "Connect intervals.icu first." } };
  const thrValue = all.thresholdHeartRate?.value;
  const thr = typeof thrValue === "number" ? thrValue : null;
  const dayOf = (ms: number) =>
    new Date(ms - tz * 60_000).toISOString().slice(0, 10);
  const today = dayOf(request.now);
  const from = Date.parse(`${today}T00:00:00Z`) + tz * 60_000;
  const [rides, plans] = await Promise.all([
    deps.rides.listRange
      ? deps.rides.listRange(identity.userId, from, from + DAY)
      : deps.rides.listRecords(identity.userId),
    deps.plans.list(identity.userId),
  ]);
  const ridden = new Set(
    rides.filter((r) => !r.deleted).map((r) => dayOf(r.startedAt)),
  );
  const upcoming = plans
    .filter((p) => p.date >= today && !ridden.has(p.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (method === "GET")
    return { status: 200, body: { upcoming: upcoming.length } };
  if (method === "DELETE") {
    try {
      const res = await deps.fetch(
        `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events/bulk-delete`,
        {
          method: "PUT",
          headers: {
            Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            upcoming.map((p) => ({ external_id: `btc-${p.date}` })),
          ),
        },
      );
      if (!res.ok)
        return {
          status: 502,
          body: { error: `intervals.icu answered HTTP ${res.status}.` },
        };
      return { status: 200, body: { removed: upcoming.length } };
    } catch {
      return {
        status: 502,
        body: { error: "intervals.icu could not be reached." },
      };
    }
  }
  const events = upcoming.flatMap((p) => {
    const parsed = parseWorkout(p.text, thr);
    if (!parsed.ok) return [];
    return [
      {
        category: "WORKOUT",
        start_date_local: `${p.date}T00:00:00`,
        type: "Ride",
        name: p.name,
        description: intervalsWorkoutText(parsed.workout),
        external_id: `btc-${p.date}`,
      },
    ];
  });
  const eventDates = events.map((e) => e.start_date_local.slice(0, 10)).sort();
  const mark = async (ok: boolean) => {
    if (eventDates.length === 0 || !deps.plans.markSent) return;
    try {
      await deps.plans.markSent(identity.userId, eventDates, {
        ok,
        at: request.now,
      });
    } catch {
      return;
    }
  };
  try {
    const res = await deps.fetch(
      `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events/bulk?upsert=true`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(events),
      },
    );
    await mark(res.ok);
    if (!res.ok)
      return {
        status: 502,
        body: { error: `intervals.icu answered HTTP ${res.status}.` },
      };
    return { status: 200, body: { sent: events.length } };
  } catch {
    await mark(false);
    return {
      status: 502,
      body: { error: "intervals.icu could not be reached." },
    };
  }
}

export interface PlanChange {
  readonly put: readonly { date: string; name: string; text: string }[];
  readonly remove: readonly string[];
}

export async function sendPlanChange(
  deps: {
    settings: Pick<SettingsDb, "allSettings">;
    crypto: TokenCrypto | undefined;
    fetch: typeof fetch;
    now: number;
    userId?: string;
    plans?: Pick<PlanRecordsDb, "markSent">;
  },
  change: PlanChange,
): Promise<void> {
  try {
    const today = new Date(deps.now).toISOString().slice(0, 10);
    const put = change.put.filter((p) => p.date >= today);
    const remove = change.remove.filter((d) => d >= today);
    if (put.length === 0 && remove.length === 0) return;
    const all = await deps.settings.allSettings(deps.userId ?? "");
    if (all.intervalsCalendar?.value !== true) return;
    const { athleteId, apiKey } = connection(all.intervals?.value, deps.crypto);
    if (!athleteId || !apiKey) return;
    const thrValue = all.thresholdHeartRate?.value;
    const thr = typeof thrValue === "number" ? thrValue : null;
    const base = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events/bulk`;
    const headers = {
      Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}`,
      "Content-Type": "application/json",
    };
    const events = put.flatMap((p) => {
      const parsed = parseWorkout(p.text, thr);
      if (!parsed.ok) return [];
      return [
        {
          category: "WORKOUT",
          start_date_local: `${p.date}T00:00:00`,
          type: "Ride",
          name: p.name,
          description: intervalsWorkoutText(parsed.workout),
          external_id: `btc-${p.date}`,
        },
      ];
    });
    if (events.length > 0) {
      const ok = await deps
        .fetch(`${base}?upsert=true`, {
          method: "POST",
          headers,
          body: JSON.stringify(events),
        })
        .then((res) => res.ok)
        .catch(() => false);
      const markSent = deps.plans?.markSent;
      if (markSent)
        await markSent(
          deps.userId ?? "",
          events.map((e) => e.start_date_local.slice(0, 10)),
          { ok, at: deps.now },
        ).catch(() => undefined);
    }
    if (remove.length > 0)
      await deps
        .fetch(`${base}-delete`, {
          method: "PUT",
          headers,
          body: JSON.stringify(
            remove.map((d) => ({ external_id: `btc-${d}` })),
          ),
        })
        .catch(() => undefined);
  } catch {
    return;
  }
}
