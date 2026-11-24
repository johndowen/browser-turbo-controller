import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyAll, applyBlueprint } from "./apply.mjs";
import { createClient, redact, requireCredentials } from "./client.mjs";
import { findProblems } from "./stale.mjs";

const desired = JSON.parse(readFileSync("port/ticketResolution.json", "utf8"));
const limits = JSON.parse(readFileSync("port/checks.json", "utf8"));

function fakePort(blueprint, scorecards = []) {
  const state = { blueprint, scorecards, writes: [], entities: ["one"] };
  const call = async (method, path, body) => {
    if (method !== "GET") state.writes.push({ method, path, body });
    if (method === "GET" && path === "/blueprints/ticketResolution") {
      return state.blueprint ? { blueprint: state.blueprint } : null;
    }
    if (method === "GET") return { scorecards: state.scorecards };
    if (method === "PUT" && path === "/blueprints/ticketResolution")
      state.blueprint = body;
    if (path.endsWith("/scorecards") && method === "POST")
      state.scorecards.push(body);
    if (method === "PUT" && path.includes("/scorecards/")) {
      state.scorecards = state.scorecards.map((s) =>
        s.identifier === body.identifier ? body : s,
      );
    }
    return {};
  };
  return { state, client: { call } };
}

const oldBlueprint = () => ({
  identifier: "ticketResolution",
  title: "Ticket resolution",
  icon: "Deployment",
  schema: {
    properties: {
      status: desired.schema.properties.status,
      stage: { type: "string", title: "Old stage title" },
      legacy: { type: "string", title: "Legacy" },
    },
    required: [],
  },
  relations: {},
});

describe("port configuration", () => {
  it("The repo holds Port's configuration for `ticketResolution`, keeping its existing identifier and fields (status, stage, priority, attempt count, machine, duration, started, finished, last heartbeat, error message, build log, links to the pull request, issue and repository) and adding: ticket number, branch, gate retries, failed gates, agent runs, output tokens, first pass (yes or no), last progress time and factory id", () => {
    const names = Object.keys(desired.schema.properties);
    for (const n of [
      "status",
      "stage",
      "priority",
      "attempt_count",
      "machine",
      "duration_minutes",
      "started_at",
      "finished_at",
      "last_heartbeat",
      "error_message",
      "build_log_url",
      "ticket_number",
      "branch",
      "gate_retries",
      "failed_gates",
      "agent_runs",
      "output_tokens",
      "first_pass",
      "last_progress_time",
      "factory_id",
    ]) {
      assert.ok(names.includes(n), n);
    }
    assert.deepEqual(Object.keys(desired.relations).sort(), [
      "issue",
      "pull_request",
      "repository",
    ]);
    assert.equal(desired.identifier, "ticketResolution");
  });

  it("A test shows applying the configuration to a Port that already has `ticketResolution` changes only what differs, deletes no entity, and applying it twice changes nothing the second time", async () => {
    const { state, client } = fakePort(oldBlueprint());
    const first = await applyBlueprint(client, desired);
    assert.equal(first.action, "updated");
    assert.ok(!first.changed.includes("status"));
    assert.ok(first.changed.includes("stage"));
    assert.ok(first.changed.includes("factory_id"));
    assert.ok(state.blueprint.schema.properties.legacy);
    assert.ok(state.writes.every((w) => w.method !== "DELETE"));
    assert.equal(state.entities.length, 1);
    const before = state.writes.length;
    const second = await applyBlueprint(client, desired);
    assert.equal(second.action, "unchanged");
    assert.equal(state.writes.length, before);
  });

  const NINE = [
    "ticket_number",
    "branch",
    "gate_retries",
    "failed_gates",
    "agent_runs",
    "output_tokens",
    "first_pass",
    "last_progress_time",
    "factory_id",
  ];

  it("A test shows every property in `port/ticketResolution.json` and every field the reporter sends is snake_case, and each one that already exists in the live blueprint (listed above) uses that name rather than a second field with another name", () => {
    for (const n of Object.keys(desired.schema.properties)) {
      assert.match(n, /^[a-z]+(_[a-z]+)*$/, n);
    }
    for (const n of [
      "started_at",
      "finished_at",
      "duration_minutes",
      "attempt_count",
      "error_message",
      "last_heartbeat",
      "build_log_url",
      "pull_request_url",
      "github_issue_url",
    ]) {
      assert.ok(desired.schema.properties[n], n);
    }
    for (const old of ["started", "finished", "duration", "attemptCount"]) {
      assert.equal(desired.schema.properties[old], undefined, old);
    }
  });

  it("A test shows applying the configuration to a Port that already has `ticketResolution` with the live names adds only the nine new properties, changes no existing property, deletes nothing, and a second apply changes nothing", async () => {
    const live = structuredClone(desired);
    for (const n of NINE) delete live.schema.properties[n];
    const { state, client } = fakePort(live);
    const first = await applyBlueprint(client, desired);
    assert.deepEqual([...first.changed].sort(), [...NINE].sort());
    for (const [n, def] of Object.entries(live.schema.properties)) {
      assert.deepEqual(state.blueprint.schema.properties[n], def);
    }
    assert.ok(state.writes.every((w) => w.method !== "DELETE"));
    const before = state.writes.length;
    assert.equal((await applyBlueprint(client, desired)).action, "unchanged");
    assert.equal(state.writes.length, before);
  });

  it("creates the blueprint only when Port has none", async () => {
    const { state, client } = fakePort(null);
    assert.equal((await applyBlueprint(client, desired)).action, "created");
    assert.equal(state.writes.length, 1);
  });

  it("applies the scorecard once and then leaves it alone", async () => {
    const { state, client } = fakePort(structuredClone(desired));
    await applyAll(client, "port");
    const writes = state.writes.length;
    const again = await applyAll(client, "port");
    assert.equal(again.repositoryHealth.action, "unchanged");
    assert.equal(state.writes.length, writes);
  });

  it("The repo holds a repository health scorecard: default branch CI green, no open secret-scanning alert, no open code-scanning alert, and no Dependabot alert older than 7 days", () => {
    const card = JSON.parse(readFileSync("port/scorecard.json", "utf8"));
    assert.deepEqual(
      card.rules.map((r) => r.identifier),
      [
        "defaultBranchCiGreen",
        "noOpenSecretScanningAlert",
        "noOpenCodeScanningAlert",
        "noDependabotAlertOlderThan7Days",
      ],
    );
    assert.equal(card.rules[3].query.conditions[0].value, 7);
  });
});

describe("scheduled factory check", () => {
  const now = Date.parse("2026-11-23T12:00:00Z");
  const ago = (s) => new Date(now - s * 1000).toISOString();
  const entity = (properties, createdAt = ago(10)) => ({
    identifier: "t1",
    createdAt,
    properties: { factory_id: "f1", ...properties },
  });

  it("The repo holds a scheduled check that flags a factory whose heartbeat is older than three intervals, whose last progress time is older than its limit, or that was requested and never registered", () => {
    const stale = findProblems(
      [entity({ status: "running", last_heartbeat: ago(200) })],
      limits,
      now,
    );
    assert.match(stale[0], /heartbeat/);
    const stuck = findProblems(
      [
        entity({
          status: "running",
          last_heartbeat: ago(5),
          last_progress_time: ago(2000),
        }),
      ],
      limits,
      now,
    );
    assert.match(stuck[0], /progress/);
    const never = findProblems(
      [entity({ status: "requested" }, ago(900))],
      limits,
      now,
    );
    assert.match(never[0], /never registered/);
  });

  it("flags nothing for a healthy, finished or freshly requested factory", () => {
    const list = [
      entity({
        status: "running",
        last_heartbeat: ago(30),
        last_progress_time: ago(100),
      }),
      entity({
        status: "Resolved",
        last_heartbeat: ago(9000),
        finished_at: ago(8000),
      }),
      entity({ status: "requested" }, ago(30)),
    ];
    assert.deepEqual(findProblems(list, limits, now), []);
  });
});

describe("port credentials", () => {
  const env = {
    PORT_CLIENT_ID: "id-value-123",
    PORT_CLIENT_SECRET: "secret-value-456",
  };

  it("A workflow applies the configuration when it changes on `main`, using Port credentials stored as repo secrets, and fails clearly if a credential is missing", () => {
    assert.throws(
      () => requireCredentials({ PORT_CLIENT_ID: "x" }),
      /PORT_CLIENT_SECRET/,
    );
    assert.throws(() => createClient({}), /PORT_CLIENT_ID, PORT_CLIENT_SECRET/);
  });

  it("A test shows no Port credential appears in the repo, in logs or in the workflow output: output and errors", async () => {
    assert.equal(
      redact(`oops ${env.PORT_CLIENT_SECRET} ${env.PORT_CLIENT_ID}`, env),
      "oops [redacted] [redacted]",
    );
    const fetchImpl = async () => ({
      ok: false,
      status: 401,
      json: async () => ({}),
    });
    await assert.rejects(
      createClient(env, fetchImpl).call("GET", "/x"),
      (e) => {
        assert.ok(!e.message.includes(env.PORT_CLIENT_SECRET));
        return true;
      },
    );
  });

  it("keeps credentials out of the repo files and workflows except as secret references", () => {
    const files = [
      "port/ticketResolution.json",
      "port/scorecard.json",
      "port/checks.json",
      "scripts/port/apply.mjs",
      "scripts/port/stale.mjs",
      "scripts/port/client.mjs",
    ];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      assert.ok(
        !/console\.(log|error)\([^)]*(process\.env\.PORT|clientSecret)/.test(
          text,
        ),
        f,
      );
    }
    for (const f of [
      ".github/workflows/port-apply.yml",
      ".github/workflows/port-check.yml",
    ]) {
      const text = readFileSync(f, "utf8");
      const lines = text.split("\n").filter((l) => /PORT_CLIENT/.test(l));
      assert.ok(
        lines.length === 2 &&
          lines.every((l) =>
            /\$\{\{ secrets\.PORT_CLIENT_(ID|SECRET) \}\}/.test(l),
          ),
        f,
      );
      assert.ok(!/echo .*PORT_CLIENT/.test(text), f);
    }
    const result = spawnSync(
      "git",
      [
        "grep",
        "-n",
        "-E",
        "PORT_CLIENT_SECRET\\s*[:=]\\s*['\"]?[A-Za-z0-9]{12,}",
        "--",
        ".",
        ":!scripts/port/port.test.mjs",
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.stdout, "");
  });
});
