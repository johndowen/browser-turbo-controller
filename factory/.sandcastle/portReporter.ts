import { hostname } from "node:os";

export const HEARTBEAT_SECONDS = 300;
export const SEND_TIMEOUT_MS = 10000;

export const TICKET_FIELDS = [
  "ticket_number",
  "branch",
  "status",
  "stage",
  "attempt_count",
  "gate_retries",
  "failed_gates",
  "agent_runs",
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
  "cost_usd",
  "first_pass",
  "duration_minutes",
  "started_at",
  "finished_at",
  "factory_id",
] as const;

export const FACTORY_FIELDS = [
  "factory_id",
  "machine",
  "branch",
  "status",
  "stage",
  "ticket_number",
  "started_at",
  "finished_at",
  "last_heartbeat",
  "last_progress_time",
  "build_log_url",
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
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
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
      ticket_number: record.ticketNumber,
      branch: record.branch,
      status: record.status === "merged" ? "Resolved" : "Failed",
      stage: record.stage,
      attempt_count: record.attempts,
      gate_retries: record.gateRetries,
      failed_gates: record.failedGates,
      agent_runs: record.agentRuns,
      input_tokens: record.inputTokens,
      output_tokens: record.outputTokens,
      cache_read_tokens: record.cacheReadTokens,
      cache_write_tokens: record.cacheWriteTokens,
      cost_usd: record.costUsd,
      first_pass: record.status === "merged" && record.attempts === 1,
      duration_minutes: record.minutes,
      started_at: iso(record.started),
      finished_at: iso(record.finished),
      factory_id: factoryId,
    },
    TICKET_FIELDS,
  );
  const entity: Record<string, unknown> = {
    identifier: `ticket-${record.ticketNumber}-${factoryId}`,
    title: `#${record.ticketNumber} ${record.title}`,
    properties,
  };
  if (record.pullRequest) {
    entity.relations = { pull_request: record.pullRequest };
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
        factory_id: info.factoryId,
        machine,
        branch: info.branch,
        status: state.status,
        stage: state.stage,
        ticket_number: state.ticket,
        started_at: iso(state.started),
        finished_at: state.finished ? iso(state.finished) : undefined,
        last_heartbeat: iso(state.heartbeat),
        last_progress_time: iso(state.progress),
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

  function warnOnce(error: unknown) {
    if (warned) return;
    warned = true;
    const reason = error instanceof Error ? error.message : String(error);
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
        .catch(warnOnce)
        .finally(() => timer && clearTimeout(timer));
    } catch (error) {
      warnOnce(error);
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
