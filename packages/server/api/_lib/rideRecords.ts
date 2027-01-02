import { gunzipSync, gzipSync } from "node:zlib";
import {
  type Analysis,
  analyseRide,
  listRides,
  type RideBlock,
  readOutdoorRide,
  rideBlocks,
  routeShape,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import { type DailyFitnessDb, recomputeFrom, utcDay } from "./dailyFitness.js";
import {
  accountBands,
  accountBests,
  accountDrift,
  accountDurability,
  accountRideBests,
  DURABILITY_RULE,
  noPowerResult,
  type RideResult,
  type RideResultStatus,
  type RideResultsDb,
  resultsOfLines,
  withAccountFtp,
  withEfforts,
} from "./rideResults.js";
import type { RideBlobs } from "./rides.js";
import type { SettingsDb } from "./settings.js";
import { MAX_FUTURE_MS, type Reply } from "./workouts.js";

const MAX_RIDE_LINES = 200_000;
const ID = /^[A-Za-z0-9_-]{1,100}$/;

export interface RideRecord {
  readonly id: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly source: string;
  readonly name: string;
  readonly summary?: unknown;
  readonly version: number;
  readonly deleted: boolean;
  readonly pointer: string;
  readonly seq?: number;
}
const MAX_BLOCKS = 400;

export interface RideRecordsDb {
  listRecords(userId: string): Promise<RideRecord[]>;
  listRange?(userId: string, from: number, to: number): Promise<RideRecord[]>;
  lastSeq?(userId: string): Promise<number>;
  listSyncKeys?(
    userId: string,
  ): Promise<{ id: string; pointer: string; deleted: boolean; seq: number }[]>;
  listChanged?(
    userId: string,
    since: number,
    alsoIds: string[],
  ): Promise<RideRecord[]>;
  getRecord(userId: string, id: string): Promise<RideRecord | null>;
  putRecord(userId: string, row: RideRecord): Promise<void>;
  listLackingBlocks?(
    userId: string,
    limit: number,
  ): Promise<{ id: string; version: number }[]>;
  addBlocks?(
    userId: string,
    id: string,
    version: number,
    blocks: readonly RideBlock[],
  ): Promise<boolean>;
}

const refused = { status: 401, body: { error: "Sign in required." } };
const pointerFor = (userId: string, id: string) =>
  `rides/${encodeURIComponent(userId)}/${id}.records.json.gz`;
const details = ({ pointer: _p, deleted: _d, seq: _s, ...r }: RideRecord) => ({
  ...r,
  summary: r.summary ?? null,
});
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const orNull = (v: unknown) => v === null || num(v);
const validSummary = (s: unknown): boolean => {
  if (s === undefined || s === null) return true;
  if (typeof s !== "object") return false;
  const o = s as Record<string, unknown>;
  return (
    typeof o.name === "string" &&
    o.name.length <= 200 &&
    num(o.startedAt) &&
    num(o.durationSeconds) &&
    orNull(o.load) &&
    orNull(o.plannedLoad) &&
    typeof o.loadSource === "string" &&
    o.loadSource.length <= 40 &&
    typeof o.outdoor === "boolean" &&
    orNull(o.averagePower) &&
    orNull(o.averageHeartRate) &&
    orNull(o.distanceMeters) &&
    (o.climbMeters === undefined ||
      (typeof o.climbMeters === "number" &&
        Number.isFinite(o.climbMeters) &&
        o.climbMeters >= 0)) &&
    Array.isArray(o.powerGraph) &&
    o.powerGraph.length <= 48 &&
    o.powerGraph.every(
      (p) =>
        typeof p === "object" &&
        p !== null &&
        num((p as Record<string, unknown>).percentOfFtp) &&
        num((p as Record<string, unknown>).zone),
    )
  );
};
const canon = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(canon);
  if (v === null || typeof v !== "object") return v;
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => [k, canon(x)]),
  );
};
const sameSummary = (a: unknown, b: unknown) =>
  JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
const keep = (s: unknown) => {
  if (s === undefined || s === null) return null;
  const o = s as Record<string, unknown>;
  return {
    name: o.name,
    startedAt: o.startedAt,
    durationSeconds: o.durationSeconds,
    load: o.load,
    loadSource: o.loadSource,
    plannedLoad: o.plannedLoad,
    outdoor: o.outdoor,
    averagePower: o.averagePower,
    averageHeartRate: o.averageHeartRate,
    distanceMeters: o.distanceMeters,
    ...(o.climbMeters === undefined ? {} : { climbMeters: o.climbMeters }),
    powerGraph: (o.powerGraph as Record<string, unknown>[]).map((p) => ({
      percentOfFtp: p.percentOfFtp,
      zone: p.zone,
    })),
  };
};

const validBlocks = (b: unknown): boolean =>
  b === undefined ||
  (Array.isArray(b) &&
    b.length <= MAX_BLOCKS &&
    b.every((x) => {
      if (typeof x !== "object" || x === null) return false;
      const o: { [k: string]: unknown } = x;
      return (
        typeof o.seconds === "number" &&
        Number.isFinite(o.seconds) &&
        o.seconds > 0 &&
        typeof o.fromPercent === "number" &&
        Number.isFinite(o.fromPercent) &&
        typeof o.toPercent === "number" &&
        Number.isFinite(o.toPercent)
      );
    }));

const withBlocks = <S extends object | null>(
  summary: S,
  lines: readonly string[],
): S => {
  if (summary === null) return summary;
  let blocks: unknown = null;
  try {
    blocks = rideBlocks(lines);
  } catch {}
  return Array.isArray(blocks) ? { ...summary, blocks } : summary;
};

const withShape = <S extends object | null>(
  summary: S,
  lines: readonly string[],
): S | (S & { routeShape: unknown }) => {
  if (summary === null) return summary;
  let shape: unknown = null;
  try {
    const ride = readOutdoorRide(lines);
    shape = ride ? routeShape(ride) : null;
  } catch {}
  if (!Array.isArray(shape)) return summary;
  return { ...summary, routeShape: shape };
};

const resultOfLinesOrNone = (
  id: string,
  startedAt: number,
  lines: readonly string[],
) => {
  try {
    return resultsOfLines(id, startedAt, lines);
  } catch {
    return noPowerResult(id, startedAt, false, lines);
  }
};

const hasReadableRecording = async (
  blobs: RideBlobs,
  row: { id: string; startedAt: number; pointer: string },
): Promise<boolean> => {
  const file = await blobs.get(row.pointer);
  return !!file && resultOrNone(row.id, row.startedAt, file) !== null;
};

const resultOrNone = (
  id: string,
  startedAt: number,
  file: Uint8Array,
): RideResult | null => {
  try {
    const parsed: unknown = JSON.parse(gunzipSync(file).toString("utf8"));
    return Array.isArray(parsed) && parsed.every((l) => typeof l === "string")
      ? resultOfLinesOrNone(id, startedAt, parsed)
      : null;
  } catch {
    return null;
  }
};

const newestSeq = async (db: RideRecordsDb, userId: string) => {
  if (db.lastSeq) {
    return db.lastSeq(userId);
  }
  const records = await db.listRecords(userId);
  return records.reduce((m, r) => Math.max(m, r.seq ?? 0), 0);
};

const nextSeq = async (db: RideRecordsDb, userId: string) =>
  (await newestSeq(db, userId)) + 1;

const currentFtp = async (
  settings: SettingsDb | undefined,
  userId: string,
): Promise<number> => {
  const value = (await settings?.allSettings(userId))?.ftp?.value;
  return typeof value === "number" && value > 0 ? value : 0;
};

const needsAccountFtpEfforts = (
  r: RideResultStatus,
  accountFtp: number,
): boolean =>
  r.complete &&
  !r.noRecording &&
  accountFtp > 0 &&
  !(r.ftp != null && r.ftp > 0) &&
  r.effortsFtp !== accountFtp;

const MAX_BACKFILL = 10;

async function addMissingBlocks(
  db: RideRecordsDb,
  results: RideResultsDb | undefined,
  userId: string,
): Promise<void> {
  const { listLackingBlocks, addBlocks } = db;
  const getLines = results?.getLines;
  if (!listLackingBlocks || !addBlocks || !results || !getLines) return;
  let rows: { id: string; version: number }[];
  try {
    rows = await listLackingBlocks.call(db, userId, MAX_BACKFILL);
  } catch {
    return;
  }
  for (const row of rows) {
    try {
      const lines = await getLines.call(results, userId, row.id);
      if (lines === null) continue;
      let blocks: RideBlock[] = [];
      if (lines.length > 0) {
        try {
          const made = rideBlocks(lines);
          if (Array.isArray(made) && made.length <= MAX_BLOCKS) blocks = made;
        } catch {}
      }
      await addBlocks.call(db, userId, row.id, row.version, blocks);
    } catch {}
  }
}

const statusOf = async (
  results: RideResultsDb,
  userId: string,
): Promise<RideResultStatus[]> =>
  results.listStatus
    ? results.listStatus(userId)
    : (await results.listResults(userId)).map((r) => ({
        id: r.id,
        complete:
          r.drift?.efforts !== undefined &&
          (r.drift.durability !== undefined
            ? "ftp" in r.drift.durability &&
              r.drift.durabilityRule === DURABILITY_RULE
            : r.drift.samples.length === 0) &&
          r.complete === true,
        ftp: r.drift?.ftp ?? null,
        effortsFtp: r.drift?.effortsFtp ?? null,
        noRecording: r.noRecording === true || r.lines?.length === 0,
        hasBests: r.bests.some((b) => b !== null),
      }));

const heldResult = async (
  results: RideResultsDb,
  userId: string,
  id: string,
): Promise<RideResult | null> =>
  results.getResult
    ? results.getResult(userId, id)
    : ((await results.listResults(userId)).find((r) => r.id === id) ?? null);

async function backfillSummaries(
  db: RideRecordsDb,
  blobs: RideBlobs,
  userId: string,
  rows: RideRecord[],
): Promise<RideRecord[]> {
  let seq = rows.reduce((m, r) => Math.max(m, r.seq ?? 0), 0);
  let tried = 0;
  const out = [...rows];
  for (const [i, row] of rows.entries()) {
    if (tried >= MAX_BACKFILL) break;
    if (row.deleted || row.summary) continue;
    tried += 1;
    try {
      const file = await blobs.get(row.pointer);
      if (!file) continue;
      const lines = JSON.parse(gunzipSync(file).toString("utf8")) as string[];
      const found = (
        await listRides({
          ids: async () => [row.id],
          read: async () => lines,
          file: () => ({ append() {}, lines: () => lines, clear() {} }),
        })
      )[0];
      if (!found) continue;
      const { id: _id, ...rest } = found;
      if (!validSummary(rest)) continue;
      const saved: RideRecord = {
        ...row,
        summary: keep(rest),
        version: row.version + 1,
        seq: ++seq,
      };
      await db.putRecord(userId, saved);
      out[i] = saved;
    } catch {}
  }
  return out;
}

const lacksCadence = (analysis: unknown): boolean =>
  typeof analysis === "object" &&
  analysis !== null &&
  "chart" in analysis &&
  typeof analysis.chart === "object" &&
  analysis.chart !== null &&
  !("cadence" in analysis.chart);

const routeLineOf = (line: string): boolean => {
  try {
    const v: unknown = JSON.parse(line);
    return (
      typeof v === "object" &&
      v !== null &&
      Object.entries(v).find(([k]) => k === "type")?.[1] === "outdoor-route"
    );
  } catch {
    return false;
  }
};

const validRouteLine = (line: unknown): line is string => {
  if (typeof line !== "string") return false;
  try {
    const v: unknown = JSON.parse(line);
    if (typeof v !== "object" || v === null) return false;
    const get = (k: string) => Object.entries(v).find(([n]) => n === k)?.[1];
    const points = get("points");
    return (
      get("type") === "outdoor-route" &&
      Array.isArray(points) &&
      points.length > 0 &&
      points.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 3 &&
          p.every((n) => typeof n === "number" && Number.isFinite(n)),
      )
    );
  } catch {
    return false;
  }
};

const heldLines = async (
  deps: { blobs: RideBlobs },
  pointer: string,
): Promise<string[] | null> => {
  const file = await deps.blobs.get(pointer);
  if (file === null) return null;
  try {
    const parsed: unknown = JSON.parse(gunzipSync(file).toString("utf8"));
    return Array.isArray(parsed) && parsed.every((l) => typeof l === "string")
      ? parsed
      : null;
  } catch {
    return null;
  }
};

export async function handleRideRecords(
  request: {
    method: string;
    authorization: string | undefined;
    query: {
      id?: string;
      since?: string;
      bests?: string;
      bands?: string;
      drift?: string;
      durability?: string;
      rideBests?: string;
      ride?: string;
      stored?: string;
      route?: string;
      from?: string;
      to?: string;
      fill?: string;
      incomplete?: string;
      limit?: string;
    };
    body: unknown;
    now: number;
  },
  deps: {
    auth: Auth;
    db: RideRecordsDb;
    blobs: RideBlobs;
    daily?: DailyFitnessDb;
    results?: RideResultsDb;
    settings?: SettingsDb;
  },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const { userId } = identity;
  const refreshDays = async (seq: number, ...times: number[]) => {
    if (!deps.daily) return;
    try {
      const { daily } = deps;
      const worked = daily.throughSeq
        ? (await daily.throughSeq(userId)) === seq - 1
        : false;
      await recomputeFrom(
        { daily, rides: deps.db },
        userId,
        utcDay(Math.min(...times)),
        request.now,
      );
      if (worked) await daily.setThroughSeq?.(userId, seq);
    } catch (e) {
      console.error(`daily fitness not updated: ${String(e)}`);
    }
  };
  try {
    if (request.method === "GET" && request.query.stored !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      const records = (await deps.db.listRecords(userId)).filter(
        (r) => !r.deleted,
      );
      const results = await statusOf(deps.results, userId);
      const noRec = (r: { noRecording: boolean }) => r.noRecording;
      const held = new Set(
        results.filter((r) => r.complete && !noRec(r)).map((r) => r.id),
      );
      const unfinished = new Set(
        results.filter((r) => !r.complete).map((r) => r.id),
      );
      if (request.query.stored === "") {
        return {
          status: 200,
          body: {
            ids: records.filter((r) => held.has(r.id)).map((r) => r.id),
            missing: records
              .filter((r) => !held.has(r.id))
              .map((r) => ({
                id: r.id,
                name: r.name,
                ...(unfinished.has(r.id) ? { preparing: true } : {}),
              })),
          },
        };
      }
      const wanted = records.find((r) => r.id === request.query.stored);
      const lines =
        wanted && held.has(wanted.id)
          ? deps.results.getLines
            ? await deps.results.getLines(userId, wanted.id)
            : ((await deps.results.listResults(userId)).find(
                (r) => r.id === wanted.id,
              )?.lines ?? null)
          : null;
      if (!lines) return { status: 404, body: { error: "No such Ride." } };
      return { status: 200, body: { lines } };
    }
    if (request.method === "GET" && request.query.ride !== undefined) {
      const row = await deps.db.getRecord(userId, request.query.ride);
      if (!row || row.deleted)
        return { status: 404, body: { error: "No such Ride." } };
      const head = deps.results?.getAnalysis
        ? await deps.results.getAnalysis(userId, row.id)
        : null;
      if (head?.analysis && !(head.hasPower && lacksCadence(head.analysis)))
        return {
          status: 200,
          body: { analysis: head.analysis, hasPower: head.hasPower },
        };
      const stored =
        deps.results && !head
          ? await heldResult(deps.results, userId, row.id)
          : undefined;
      let analysis: Analysis | null = null;
      if (deps.results) {
        try {
          const lines = deps.results.getLines
            ? await deps.results.getLines(userId, row.id)
            : (stored?.lines ?? null);
          if (lines) analysis = analyseRide(lines);
        } catch {}
      }
      const hasPower =
        analysis !== null &&
        analysis.ridden !== null &&
        (head ? head.hasPower : stored?.hasPower !== false);
      if (analysis && hasPower && deps.results?.putAnalysis)
        await deps.results.putAnalysis(userId, row.id, analysis);
      if (analysis && hasPower)
        return { status: 200, body: { analysis, hasPower: true } };
      if (head?.analysis && head.hasPower)
        return {
          status: 200,
          body: { analysis: head.analysis, hasPower: head.hasPower },
        };
      const withSamples =
        head && deps.results
          ? await heldResult(deps.results, userId, row.id)
          : stored;
      const samples = withSamples?.samples ?? [];
      const time = samples.map((s) => s.second);
      const bare: Analysis = {
        name: row.name,
        ftp: analysis?.ftp ?? 0,
        startedAt: row.startedAt,
        elapsedSeconds: row.durationSeconds,
        ridden: null,
        planned: null,
        loadDifference: null,
        averageHeartRate: null,
        distanceMeters: null,
        laps: [],
        groups: [],
        gaps: [],
        chart: {
          time,
          power: samples.map(() => null),
          heartRate: samples.map((s) => s.heartRate),
          target: samples.map(() => null),
        },
        outdoorLoad: null,
      };
      if (withSamples && deps.results?.putAnalysis)
        await deps.results.putAnalysis(userId, row.id, bare);
      return { status: 200, body: { analysis: bare, hasPower: false } };
    }
    if (request.method === "GET" && request.query.rideBests !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      return {
        status: 200,
        body: await accountRideBests(deps.results, userId),
      };
    }
    if (request.method === "GET" && request.query.drift !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      return {
        status: 200,
        body: await accountDrift(
          deps.results,
          userId,
          await currentFtp(deps.settings, userId),
        ),
      };
    }
    if (request.method === "GET" && request.query.durability !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      return {
        status: 200,
        body: await accountDurability(deps.results, userId),
      };
    }
    if (request.method === "GET" && request.query.bands !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      return { status: 200, body: await accountBands(deps.results, userId) };
    }
    if (request.method === "GET" && request.query.bests !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      const num = (v: string | undefined) =>
        v === undefined || !Number.isFinite(Number(v)) ? undefined : Number(v);
      const from = num(request.query.from);
      const to = num(request.query.to);
      return {
        status: 200,
        body: await accountBests(deps.results, userId, {
          ...(from === undefined ? {} : { from }),
          ...(to === undefined ? {} : { to }),
        }),
      };
    }
    if (request.method === "GET" && request.query.incomplete !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      const status = await statusOf(deps.results, userId);
      const countFtp = await currentFtp(deps.settings, userId);
      const done = new Set(
        status
          .filter(
            (r) =>
              r.complete &&
              !r.noRecording &&
              !needsAccountFtpEfforts(r, countFtp),
          )
          .map((r) => r.id),
      );
      const marked = new Set(
        status.filter((r) => r.complete && r.noRecording).map((r) => r.id),
      );
      let incomplete = 0;
      if (deps.db.listSyncKeys) {
        for (const k of await deps.db.listSyncKeys(userId)) {
          if (k.deleted || done.has(k.id)) continue;
          if (marked.has(k.id)) {
            const full = await deps.db.getRecord(userId, k.id);
            if (!full || !(await hasReadableRecording(deps.blobs, full)))
              continue;
          }
          incomplete += 1;
        }
        return { status: 200, body: { incomplete } };
      }
      for (const r of await deps.db.listRecords(userId)) {
        if (r.deleted || done.has(r.id)) continue;
        if (marked.has(r.id) && !(await hasReadableRecording(deps.blobs, r)))
          continue;
        incomplete += 1;
      }
      return { status: 200, body: { incomplete } };
    }
    if (request.method === "POST" && request.query.fill !== undefined) {
      if (!deps.results) return { status: 404, body: { error: "Not found." } };
      const limit = Number(request.query.limit);
      let budget = Number.isFinite(limit) && limit > 0 ? limit : Infinity;
      let filled = 0;
      const accountFtp = await currentFtp(deps.settings, userId);
      const stored = await statusOf(deps.results, userId);
      const stale = new Set(
        stored
          .filter((r) => needsAccountFtpEfforts(r, accountFtp))
          .map((r) => r.id),
      );
      const complete = new Set(
        stored.filter((r) => r.complete && !stale.has(r.id)).map((r) => r.id),
      );
      const marked = new Set(
        stored.filter((r) => r.complete && r.noRecording).map((r) => r.id),
      );
      for (const row of await deps.db.listRecords(userId)) {
        if (row.deleted) {
          await deps.results.removeResult(userId, row.id);
          continue;
        }
        if (budget <= 0) break;
        if (complete.has(row.id)) {
          if (!marked.has(row.id)) continue;
          if (!(await hasReadableRecording(deps.blobs, row))) continue;
        }
        budget -= 1;
        filled += 1;
        try {
          const file = await deps.blobs.get(row.pointer);
          const read = file ? resultOrNone(row.id, row.startedAt, file) : null;
          let result: RideResult = noPowerResult(
            row.id,
            row.startedAt,
            false,
            [],
          );
          if (read !== null) {
            result = withAccountFtp(read, accountFtp);
          } else if (stored.find((r) => r.id === row.id)?.hasBests) {
            const held = await heldResult(deps.results, userId, row.id);
            if (held?.bests.some((b) => b !== null))
              result = {
                ...held,
                lines: [],
                complete: true,
                drift: withEfforts(
                  held.drift ?? { ftp: null, samples: [] },
                  accountFtp,
                ),
              };
          }
          if (read === null && !file) {
            const held = await heldResult(deps.results, userId, row.id);
            const lines = await deps.results.getLines?.(userId, row.id);
            if (
              held?.drift &&
              held.drift.durabilityRule !== DURABILITY_RULE &&
              held.drift.samples.length > 0 &&
              lines
            )
              result = {
                ...held,
                lines,
                complete: true,
                drift: withEfforts(held.drift, accountFtp),
              };
          }
          await deps.results.putResult(userId, result);
        } catch (e) {
          console.error(`ride ${row.id} not worked out: ${String(e)}`);
        }
      }
      return { status: 200, body: { ok: true, filled } };
    }
    if (request.method === "GET") {
      const sinceNum =
        request.query.since === undefined
          ? undefined
          : Number(request.query.since);
      if (
        request.query.id === undefined &&
        sinceNum !== undefined &&
        Number.isFinite(sinceNum) &&
        deps.db.listSyncKeys &&
        deps.db.listChanged &&
        deps.db.lastSeq
      ) {
        const keys = await deps.db.listSyncKeys(userId);
        const present = new Set(
          (await deps.blobs.list(`rides/${encodeURIComponent(userId)}/`)).map(
            (b) => b.pathname,
          ),
        );
        const lackingIds = keys
          .filter((k) => !k.deleted && !present.has(k.pointer))
          .map((k) => k.id);
        const lacking = new Set(lackingIds);
        await addMissingBlocks(deps.db, deps.results, userId);
        const rows = await backfillSummaries(
          deps.db,
          deps.blobs,
          userId,
          await deps.db.listChanged(userId, sinceNum, lackingIds),
        );
        const cursor = await deps.db.lastSeq(userId);
        return {
          status: 200,
          body: {
            rides: rows
              .filter((r) => !r.deleted)
              .map((r) =>
                lacking.has(r.id)
                  ? { ...details(r), fileMissing: true }
                  : details(r),
              ),
            deleted: rows
              .filter((r) => r.deleted && (r.seq ?? 0) > sinceNum)
              .map((r) => r.id),
            cursor,
          },
        };
      }
      if (request.query.id === undefined) {
        await addMissingBlocks(deps.db, deps.results, userId);
        const rows = await backfillSummaries(
          deps.db,
          deps.blobs,
          userId,
          await deps.db.listRecords(userId),
        );
        const cursor = rows.reduce((m, r) => Math.max(m, r.seq ?? 0), 0);
        const present = new Set(
          (await deps.blobs.list(`rides/${encodeURIComponent(userId)}/`)).map(
            (b) => b.pathname,
          ),
        );
        const lacking = new Set(
          rows
            .filter((r) => !r.deleted && !present.has(r.pointer))
            .map((r) => r.id),
        );
        const marked = (r: RideRecord) =>
          lacking.has(r.id) ? { ...details(r), fileMissing: true } : details(r);
        const since =
          request.query.since === undefined
            ? undefined
            : Number(request.query.since);
        if (since === undefined || !Number.isFinite(since))
          return {
            status: 200,
            body: {
              rides: rows.filter((r) => !r.deleted).map(marked),
              cursor,
            },
          };
        const changed = rows.filter((r) => (r.seq ?? 0) > since);
        return {
          status: 200,
          body: {
            rides: rows
              .filter(
                (r) =>
                  !r.deleted && ((r.seq ?? 0) > since || lacking.has(r.id)),
              )
              .map(marked),
            deleted: changed.filter((r) => r.deleted).map((r) => r.id),
            cursor,
          },
        };
      }
      return { status: 404, body: { error: "No such Ride." } };
    }
    if (request.method === "POST" && request.query.route !== undefined) {
      const row = await deps.db.getRecord(userId, request.query.route);
      if (!row || row.deleted)
        return { status: 404, body: { error: "No such Ride." } };
      const sent =
        typeof request.body === "object" &&
        request.body !== null &&
        "line" in request.body
          ? request.body.line
          : undefined;
      if (!validRouteLine(sent))
        return { status: 400, body: { error: "Bad route." } };
      const current = await heldLines(deps, row.pointer);
      if (!current) return { status: 404, body: { error: "No such Ride." } };
      if (current.some(routeLineOf)) {
        const held = row.summary;
        if (
          typeof held === "object" &&
          held !== null &&
          !("routeShape" in held)
        ) {
          const summary = withShape(held, current);
          if ("routeShape" in summary)
            await deps.db.putRecord(userId, {
              ...row,
              summary,
              seq: await nextSeq(deps.db, userId),
              version: row.version + 1,
            });
        }
        return { status: 200, body: { added: false } };
      }
      const next = [...current, sent];
      await deps.blobs.put(row.pointer, gzipSync(JSON.stringify(next)));
      const version = row.version + 1;
      await deps.db.putRecord(userId, {
        ...row,
        summary:
          typeof row.summary === "object" && row.summary !== null
            ? withShape(row.summary, next)
            : row.summary,
        seq: await nextSeq(deps.db, userId),
        version,
      });
      await deps.results
        ?.putResult(userId, resultOfLinesOrNone(row.id, row.startedAt, next))
        .catch(() => undefined);
      return { status: 200, body: { added: true, version } };
    }
    if (request.method === "DELETE") {
      const target = request.query.id;
      if (target === undefined || !ID.test(target))
        return { status: 400, body: { error: "Bad Ride." } };
      const row = await deps.db.getRecord(userId, target);
      if (row?.deleted) return { status: 200, body: { ok: true } };
      const seq = await nextSeq(deps.db, userId);
      await deps.db.putRecord(userId, {
        seq,
        id: target,
        startedAt: row?.startedAt ?? 0,
        durationSeconds: row?.durationSeconds ?? 0,
        load: row?.load ?? null,
        source: row?.source ?? "",
        name: row?.name ?? "",
        summary: row?.summary ?? null,
        version: (row?.version ?? 0) + 1,
        deleted: true,
        pointer: row?.pointer ?? pointerFor(userId, target),
      });
      if (row) await deps.blobs.remove([row.pointer]);
      await deps.results?.removeResult(userId, target).catch(() => undefined);
      if (row) await refreshDays(seq, row.startedAt);
      return { status: 200, body: { ok: true } };
    }
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (typeof c !== "object" || c === null)
      return { status: 400, body: { error: "Bad Ride." } };
    const {
      id,
      startedAt,
      durationSeconds,
      load,
      source,
      name,
      lines,
      summary,
    } = c as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !ID.test(id) ||
      typeof startedAt !== "number" ||
      !Number.isFinite(startedAt) ||
      typeof durationSeconds !== "number" ||
      !Number.isFinite(durationSeconds) ||
      (load !== null && (typeof load !== "number" || !Number.isFinite(load))) ||
      typeof source !== "string" ||
      source.length > 40 ||
      typeof name !== "string" ||
      name.length > 200 ||
      !Array.isArray(lines) ||
      lines.length > MAX_RIDE_LINES ||
      !lines.every((l) => typeof l === "string") ||
      !validSummary(summary) ||
      !validBlocks(
        typeof summary === "object" && summary !== null && "blocks" in summary
          ? summary.blocks
          : undefined,
      )
    )
      return { status: 400, body: { error: "Bad Ride." } };
    if (startedAt > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    const held = await deps.db.getRecord(userId, id);
    if (held?.deleted)
      return { status: 200, body: { ok: true, deleted: true } };
    const pointer = pointerFor(userId, id);
    const before = held ? await heldLines(deps, pointer) : null;
    const route = before?.filter(routeLineOf) ?? [];
    const sentLines = lines.map(String);
    const kept =
      route.length > 0 && !sentLines.some(routeLineOf)
        ? [...sentLines, ...route]
        : sentLines;
    const keptSummary = withBlocks(withShape(keep(summary), kept), kept);
    const data = gzipSync(JSON.stringify(kept));
    const old = held && (await deps.blobs.get(pointer));
    const same =
      held &&
      old !== null &&
      Buffer.compare(Buffer.from(old), data) === 0 &&
      held.startedAt === startedAt &&
      held.durationSeconds === durationSeconds &&
      held.load === load &&
      held.source === source &&
      held.name === name &&
      sameSummary(held.summary, keptSummary);
    if (held && same)
      return { status: 200, body: { ok: true, version: held.version } };
    await deps.blobs.put(pointer, data);
    const version = (held?.version ?? 0) + 1;
    const seq = await nextSeq(deps.db, userId);
    await deps.db.putRecord(userId, {
      seq,
      id,
      startedAt,
      durationSeconds,
      load,
      source,
      name,
      summary: keptSummary,
      version,
      deleted: false,
      pointer,
    });
    await refreshDays(seq, startedAt, held?.startedAt ?? startedAt);
    const stored = resultOfLinesOrNone(id, startedAt, kept);
    await deps.results?.putResult(userId, stored).catch(() => undefined);
    const results = deps.results;
    if (stored.hasPower && results?.putAnalysis) {
      try {
        const analysis = analyseRide(kept);
        if (analysis.ridden !== null)
          await results.putAnalysis(userId, id, analysis);
      } catch {}
    }
    return { status: 200, body: { ok: true, version } };
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    console.error(`ride store unavailable: ${err.name}: ${err.message}`);
    return { status: 503, body: { error: "storage-unavailable" } };
  }
}
