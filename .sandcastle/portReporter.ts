import { hostname } from "node:os";

export const HEARTBEAT_SECONDS = 300;
export const SEND_TIMEOUT_MS = 10000;

export const TICKET_FIELDS = [
  "ticketNumber",
  "branch",
  "status",
  "stage",
  "attemptCount",
  "gateRetries",
  "failedGates",
  "agentRuns",
  "outputTokens",
  "firstPass",
  "duration",
  "started",
  "finished",
  "factoryId",
] as const;

export const FACTORY_FIELDS = [
  "factoryId",
  "machine",
  "branch",
  "status",
  "stage",
  "ticketNumber",
  "started",
  "finished",
  "lastHeartbeat",
  "lastProgressTime",
  "buildLog",
] as const;

export type TicketRecord = {
  ticketNumber: number;
  title: string;
  branch: string;
  status: "merged" | "failed";
  stage: string;
  attempts: number;
  gateRetries: number;
  failedGates: string[];
  agentRuns: number;
  outputTokens: number;
  minutes: number;
  started: Date;
  finished: Date;
  pullRequest?: string;
};

export type PortCall = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<unknown>;

export type ReporterDeps = {
  env: Record<string, string | undefined>;
  makeCall: () => PortCall;
  log: (line: string) => void;
  now: () => Date;
  machine: string;
  schedule: (fn: () => void, ms: number) => () => void;
  timeoutMs: number;
};

export type FactoryInfo = {
  factoryId: string;
  branch: string;
  tickets: number[];
};

function pick<T extends Record<string, unknown>>(
  source: T,
  allowed: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

const iso = (d: Date) => d.toISOString();

export function ticketEntity(record: TicketRecord, factoryId: string) {
  const properties = pick(
    {
      ticketNumber: record.ticketNumber,
      branch: record.branch,
      status: record.status,
      stage: record.stage,
      attemptCount: record.attempts,
      gateRetries: record.gateRetries,
      failedGates: record.failedGates,
      agentRuns: record.agentRuns,
      outputTokens: record.outputTokens,
      firstPass: record.status === "merged" && record.attempts === 1,
      duration: record.minutes,
      started: iso(record.started),
      finished: iso(record.finished),
      factoryId,
    },
    TICKET_FIELDS,
  );
  const entity: Record<string, unknown> = {
    identifier: `ticket-${record.ticketNumber}-${factoryId}`,
    title: `#${record.ticketNumber} ${record.title}`,
    properties,
  };
  if (record.pullRequest) {
    entity.relations = { pullRequest: record.pullRequest };
  }
  return entity;
}

export function factoryEntity(
  info: FactoryInfo,
  state: {
    status: string;
    stage: string;
    ticket?: number;
    started: Date;
    finished?: Date;
    heartbeat: Date;
    progress: Date;
  },
  machine: string,
) {
  return {
    identifier: `factory-${info.factoryId}`,
    title: `Factory ${info.factoryId} (${info.tickets.map((t) => `#${t}`).join(", ") || "no tickets"})`,
    properties: pick(
      {
        factoryId: info.factoryId,
        machine,
        branch: info.branch,
        status: state.status,
        stage: state.stage,
        ticketNumber: state.ticket,
        started: iso(state.started),
        finished: state.finished ? iso(state.finished) : undefined,
        lastHeartbeat: iso(state.heartbeat),
        lastProgressTime: iso(state.progress),
      },
      FACTORY_FIELDS,
    ),
  };
}

export function createReporter(info: FactoryInfo, deps: ReporterDeps) {
  const missing = ["PORT_CLIENT_ID", "PORT_CLIENT_SECRET"].filter(
    (n) => !deps.env[n]?.trim(),
  );
  const enabled = missing.length === 0;
  let call: PortCall | undefined;
  let warned = false;
  let stopTimer: (() => void) | undefined;
  const started = deps.now();
  let stage = "starting";
  let ticket: number | undefined;
  let progress = started;

  function warnOnce(reason: string) {
    if (warned) return;
    warned = true;
    deps.log(`port: sending stopped for now (${reason}); the factory goes on`);
  }

  function send(method: string, path: string, body: unknown): void {
    if (!enabled) return;
    try {
      call ??= deps.makeCall();
      const pending = call(method, path, body);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("timed out")),
          deps.timeoutMs,
        );
        timer.unref?.();
      });
      Promise.race([pending, limit])
        .catch((error) =>
          warnOnce(error instanceof Error ? error.message : String(error)),
        )
        .finally(() => timer && clearTimeout(timer));
    } catch (error) {
      warnOnce(error instanceof Error ? error.message : String(error));
    }
  }

  function upsert(entity: Record<string, unknown>) {
    send(
      "POST",
      "/blueprints/ticketResolution/entities?upsert=true&merge=true",
      entity,
    );
  }

  function pushFactory(status: string, finished?: Date) {
    upsert(
      factoryEntity(
        info,
        {
          status,
          stage,
          ticket,
          started,
          finished,
          heartbeat: deps.now(),
          progress,
        },
        deps.machine,
      ),
    );
  }

  return {
    enabled,
    start() {
      if (!enabled) {
        deps.log(
          `port: sending is off, ${missing.join(" and ")} not set. No record is sent.`,
        );
        return;
      }
      pushFactory("running");
      stopTimer = deps.schedule(
        () => pushFactory("running"),
        HEARTBEAT_SECONDS * 1000,
      );
    },
    progress(nextStage: string, nextTicket?: number) {
      stage = nextStage;
      ticket = nextTicket;
      progress = deps.now();
    },
    ticketEnded(record: TicketRecord) {
      progress = deps.now();
      upsert(ticketEntity(record, info.factoryId));
    },
    stop() {
      stopTimer?.();
      stage = "stopped";
      ticket = undefined;
      pushFactory("stopped", deps.now());
    },
  };
}

export function defaultReporterDeps(
  env: Record<string, string | undefined>,
  makeCall: () => PortCall,
  log: (line: string) => void = console.log,
): ReporterDeps {
  return {
    env,
    makeCall,
    log,
    now: () => new Date(),
    machine: hostname(),
    schedule: (fn, ms) => {
      const timer = setInterval(fn, ms);
      timer.unref();
      return () => clearInterval(timer);
    },
    timeoutMs: SEND_TIMEOUT_MS,
  };
}
