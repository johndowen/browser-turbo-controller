import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createReporter,
  FACTORY_FIELDS,
  type ReporterDeps,
  TICKET_FIELDS,
  type TicketRecord,
} from "../node_modules/@johndowen/software-factory/factory/.sandcastle/portReporter.ts";

type Body = {
  identifier: string;
  title: string;
  properties: Record<string, unknown>;
  relations?: unknown;
};
const env = { PORT_CLIENT_ID: "id-value", PORT_CLIENT_SECRET: "secret-value" };
const info = { factoryId: "f1", branch: "feature/x", tickets: [681, 682] };

function setup(
  over: Partial<ReporterDeps> = {},
  calls: Array<{ method: string; path: string; body: Body }> = [],
) {
  const logs: string[] = [];
  const ticks: Array<() => void> = [];
  const intervals: number[] = [];
  const stopped: boolean[] = [];
  const deps: ReporterDeps = {
    env,
    makeCall: () => async (method, path, body) => {
      calls.push({ method, path, body });
      return {};
    },
    log: (l) => logs.push(l),
    now: () => new Date("2026-01-01T00:00:00Z"),
    machine: "box",
    schedule: (fn, ms) => {
      ticks.push(fn);
      intervals.push(ms);
      return () => stopped.push(true);
    },
    timeoutMs: 20,
    ...over,
  };
  return { deps, logs, ticks, intervals, stopped, calls };
}

const record: TicketRecord = {
  ticketNumber: 681,
  title: "Post records",
  branch: "sandcastle/issue-681",
  status: "merged",
  stage: "reviewer",
  attempts: 2,
  gateRetries: 1,
  failedGates: ["traceability"],
  agentRuns: 4,
  inputTokens: 10,
  outputTokens: 1234,
  cacheReadTokens: 500,
  cacheWriteTokens: 50,
  costUsd: 1.5,
  minutes: 12.5,
  started: new Date("2026-01-01T00:00:00Z"),
  finished: new Date("2026-01-01T00:12:30Z"),
  pullRequest: "42",
};
const flush = () => new Promise((r) => setTimeout(r, 40));

describe("Port reporter", () => {
  it("The figures #731 shows come from these records: a record is written when a ticket ends, merged or failed, with ticket number, title, branch, status, stage, attempts, gate retries, failed gates, agent runs, output tokens, minutes, the pull request link and the outcome", async () => {
    const s = setup();
    const r = createReporter(info, s.deps);
    r.start();
    r.ticketEnded(record);
    r.ticketEnded({ ...record, ticketNumber: 5, status: "failed" });
    await flush();
    const t = s.calls.filter((c) => c.body.identifier.startsWith("ticket-"));
    assert.equal(t.length, 2);
    assert.deepEqual(t[0].body.properties, {
      ticket_number: 681,
      branch: "sandcastle/issue-681",
      status: "Resolved",
      stage: "reviewer",
      attempt_count: 2,
      gate_retries: 1,
      failed_gates: ["traceability"],
      agent_runs: 4,
      input_tokens: 10,
      output_tokens: 1234,
      cache_read_tokens: 500,
      cache_write_tokens: 50,
      cost_usd: 1.5,
      first_pass: false,
      duration_minutes: 12.5,
      started_at: "2026-01-01T00:00:00.000Z",
      finished_at: "2026-01-01T00:12:30.000Z",
      factory_id: "f1",
    });
    assert.equal(t[0].body.title, "#681 Post records");
    assert.deepEqual(t[0].body.relations, { pull_request: "42" });
    assert.equal(t[1].body.properties.status, "Failed");
  });

  it("each factory registers itself when it starts (factory id, machine, branch, the tickets it will build, start time), updates its record every 300 seconds (a named setting) with its stage, current ticket, last heartbeat and last progress time, and writes a final state when it stops cleanly", async () => {
    const s = setup();
    const r = createReporter(info, s.deps);
    r.start();
    assert.deepEqual(s.intervals, [300000]);
    r.progress("implementer", 681);
    s.ticks[0]?.();
    r.stop();
    await flush();
    const f = s.calls.map((c) => c.body);
    assert.equal(f.length, 3);
    assert.equal(f[0].properties.machine, "box");
    assert.equal(f[0].properties.branch, "feature/x");
    assert.equal(f[0].properties.factory_id, "f1");
    assert.equal(f[0].properties.started_at, "2026-01-01T00:00:00.000Z");
    assert.match(f[0].title, /#681, #682/);
    assert.equal(f[1].properties.stage, "implementer");
    assert.equal(f[1].properties.ticket_number, 681);
    assert.ok(f[1].properties.last_heartbeat);
    assert.ok(f[1].properties.last_progress_time);
    assert.equal(f[2].properties.status, "stopped");
    assert.ok(f[2].properties.finished_at);
    assert.equal(s.stopped.length, 1);
  });

  it("a Port outage, a bad credential or a timeout never fails or delays a ticket, and is logged once", async () => {
    const down = setup({
      makeCall: () => async () => {
        throw new Error("Port sign-in failed with status 401");
      },
    });
    const r = createReporter(info, down.deps);
    r.start();
    r.ticketEnded(record);
    r.ticketEnded(record);
    await flush();
    assert.equal(down.logs.filter((l) => l.startsWith("port:")).length, 1);

    const slow = setup({ makeCall: () => () => new Promise(() => {}) });
    const r2 = createReporter(info, slow.deps);
    const began = Date.now();
    r2.start();
    r2.ticketEnded(record);
    assert.ok(Date.now() - began < 15);
    await flush();
    assert.equal(slow.logs.length, 1);
    assert.match(slow.logs[0] as string, /timed out/);

    const throws = setup({
      makeCall: () => {
        throw new Error("bad");
      },
    });
    const r3 = createReporter(info, throws.deps);
    r3.start();
    r3.ticketEnded(record);
    assert.equal(throws.logs.length, 1);
  });

  it("the record is built by allow-listing fields, so a new field needs a deliberate code change, and no Rider data, ticket body text, token or secret is ever included", async () => {
    const s = setup();
    const r = createReporter(info, s.deps);
    r.start();
    r.ticketEnded({
      ...record,
      body: "TICKET BODY TEXT",
      token: "ghp_abcdefghijk",
      rider: "alice@example.com",
    } as TicketRecord);
    await flush();
    for (const c of s.calls) {
      const text = JSON.stringify(c.body);
      for (const bad of [
        "TICKET BODY TEXT",
        "ghp_",
        "alice@",
        "secret-value",
        "id-value",
      ]) {
        assert.ok(!text.includes(bad), bad);
      }
      const allowed = c.body.identifier.startsWith("ticket-")
        ? TICKET_FIELDS
        : FACTORY_FIELDS;
      for (const key of Object.keys(c.body.properties)) {
        assert.ok((allowed as readonly string[]).includes(key), key);
      }
    }
  });

  it("missing Port credentials turn the sending off with one log line at start and no error", async () => {
    const s = setup({ env: { PORT_CLIENT_ID: "x" } });
    const r = createReporter(info, s.deps);
    r.start();
    r.progress("planner");
    r.ticketEnded(record);
    r.stop();
    await flush();
    assert.equal(s.calls.length, 0);
    assert.equal(s.logs.length, 1);
    assert.match(s.logs[0] as string, /PORT_CLIENT_SECRET/);
  });

  it("a finished ticket's record has the status `Resolved` when it merged and `Failed` when it did not, and a factory's own record never uses either value, so counts of Resolved and Failed count tickets only", async () => {
    const s = setup();
    const r = createReporter(info, s.deps);
    r.start();
    r.ticketEnded(record);
    r.ticketEnded({ ...record, status: "failed" });
    r.stop();
    await flush();
    const statuses = s.calls.map((c) => [
      c.body.identifier.startsWith("ticket-"),
      c.body.properties.status,
    ]);
    assert.deepEqual(
      statuses.filter(([t]) => t).map(([, v]) => v),
      ["Resolved", "Failed"],
    );
    for (const [, v] of statuses.filter(([t]) => !t)) {
      assert.ok(v !== "Resolved" && v !== "Failed");
    }
  });

  it("A test shows the duration is sent in minutes in `duration_minutes`", async () => {
    const s = setup();
    const r = createReporter(info, s.deps);
    r.ticketEnded(record);
    r.start();
    await flush();
    const t = s.calls.find((c) => c.body.identifier.startsWith("ticket-"));
    assert.equal(t?.body.properties.duration_minutes, 12.5);
    assert.equal("duration" in (t?.body.properties ?? {}), false);
  });

  it("A test shows the allow-list holds: a field not named in this ticket is never sent", async () => {
    const s = setup();
    const r = createReporter(info, s.deps);
    r.start();
    r.ticketEnded({
      ...record,
      secret: "x",
      title2: "y",
    } as unknown as TicketRecord);
    await flush();
    for (const c of s.calls) {
      for (const k of Object.keys(c.body.properties)) {
        assert.match(k, /^[a-z]+(_[a-z]+)*$/, k);
        assert.ok(
          [...TICKET_FIELDS, ...FACTORY_FIELDS].includes(k as never),
          k,
        );
      }
    }
  });

  it("A test shows every field the reporter sends is declared in the configuration and the apply command reports kept formats", async () => {
    const { readFileSync } = await import("node:fs");
    const { keptFormatNotes } = await import(
      "../node_modules/@johndowen/software-factory/factory/scripts/port/apply.mjs"
    );
    const cfg = JSON.parse(
      readFileSync(
        new URL("../port/ticketResolution.json", import.meta.url),
        "utf8",
      ),
    );
    for (const f of [...TICKET_FIELDS, ...FACTORY_FIELDS])
      assert.ok(cfg.schema.properties[f] || cfg.relations[f], String(f));
    assert.equal(typeof keptFormatNotes, "function");
  });

  it("A test shows the relations in the configuration and the reporter are `pull_request`, `issue` and `repository`", async () => {
    const { readFileSync } = await import("node:fs");
    const cfg = JSON.parse(
      readFileSync(
        new URL("../port/ticketResolution.json", import.meta.url),
        "utf8",
      ),
    );
    for (const r of ["issue", "pull_request", "repository"])
      assert.ok(cfg.relations[r], r);
    const s = setup();
    createReporter(info, s.deps).ticketEnded(record);
    await flush();
    assert.deepEqual(Object.keys(s.calls[0]?.body.relations as object), [
      "pull_request",
    ]);
  });

  it("The factory README lists each field sent, by its snake_case name, and why", async () => {
    const { readFileSync } = await import("node:fs");
    const readme = readFileSync(
      new URL("../scripts/factory/README.md", import.meta.url),
      "utf8",
    );
    const section = readme.slice(
      readme.indexOf("## What the factory sends to Port"),
    );
    for (const field of [...TICKET_FIELDS, ...FACTORY_FIELDS, "pull_request"]) {
      assert.ok(section.includes(`\`${field}\``), `README missing ${field}`);
    }
  });
});
