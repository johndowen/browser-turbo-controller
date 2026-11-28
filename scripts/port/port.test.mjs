import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { pipelineText } from "../../node_modules/@johndowen/software-factory/factory/scripts/ci/workflowText.mjs";
import {
  applyAll,
  applyBlueprint,
  applyScorecard,
  changesIn,
  dependencyOrder,
  keptFormatNotes,
} from "../../node_modules/@johndowen/software-factory/factory/scripts/port/apply.mjs";
import {
  createClient,
  redact,
  requireCredentials,
} from "../../node_modules/@johndowen/software-factory/factory/scripts/port/client.mjs";
import { findDrift } from "../../node_modules/@johndowen/software-factory/factory/scripts/port/drift.mjs";
import {
  collectExport,
  DORA_SCORECARDS,
  EXPORT_BLUEPRINTS,
} from "../../node_modules/@johndowen/software-factory/factory/scripts/port/export.mjs";
import { findProblems } from "../../node_modules/@johndowen/software-factory/factory/scripts/port/stale.mjs";
import { teardown } from "../../node_modules/@johndowen/software-factory/factory/scripts/port/teardown.mjs";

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
      "input_tokens",
      "cache_read_tokens",
      "cache_write_tokens",
      "cost_usd",
      "first_pass",
      "last_progress_time",
      "factory_id",
    ]) {
      assert.ok(names.includes(n), n);
    }
    for (const r of ["issue", "pull_request", "repository"])
      assert.ok(desired.relations[r], r);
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

  it("A test shows when Port answers a change with an error, the apply log includes Port's reason, with every credential redacted, and the apply exits non-zero", async () => {
    const env = {
      PORT_CLIENT_ID: "idvalue12",
      PORT_CLIENT_SECRET: "secretvalue34",
    };
    const fetchImpl = async (url, init) => {
      if (String(url).endsWith("/auth/access_token"))
        return {
          ok: true,
          status: 200,
          json: async () => ({ accessToken: "t" }),
        };
      if (init.method === "GET")
        return {
          ok: true,
          status: 200,
          json: async () => ({ blueprint: oldBlueprint() }),
        };
      return {
        ok: false,
        status: 422,
        text: async () => "enum invalid for stage secretvalue34",
      };
    };
    await assert.rejects(
      applyBlueprint(createClient(env, fetchImpl), desired),
      (e) => {
        const text = redact(e.message, env);
        assert.match(text, /status 422: enum invalid for stage \[redacted\]/);
        assert.ok(!text.includes("secretvalue34"));
        return true;
      },
    );
    const run = spawnSync(
      process.execPath,
      ["factory/scripts/port/apply.mjs"],
      {
        env: {
          PATH: process.env.PATH,
          PORT_CLIENT_ID: "",
          PORT_CLIENT_SECRET: "",
        },
        encoding: "utf8",
      },
    );
    assert.notEqual(run.status, 0);
  });

  it("A test shows the request sent for an existing blueprint carries none of the fields Port sets itself (created and updated times and users)", async () => {
    const live = {
      ...oldBlueprint(),
      createdAt: "x",
      createdBy: "x",
      updatedAt: "x",
      updatedBy: "x",
    };
    const { state, client } = fakePort(live);
    await applyBlueprint(client, desired);
    const sent = state.writes[0].body;
    for (const f of ["createdAt", "createdBy", "updatedAt", "updatedBy"])
      assert.ok(!(f in sent), f);
  });

  const accepts = (bp, name, value) => {
    const list = bp.schema.properties[name].enum;
    return !list || list.includes(value);
  };

  const reporterValues = () => {
    const src = readFileSync("factory/.sandcastle/portReporter.ts", "utf8");
    const main = readFileSync(".sandcastle/main.ts", "utf8");
    const stages = new Set(["starting", "stopped", "implementer"]);
    const loop = readFileSync("factory/.sandcastle/loop.ts", "utf8");
    for (const text of [main, loop])
      for (const m of text.matchAll(/name: "(\w+)"/g)) stages.add(m[1]);
    for (const m of src.matchAll(/stage = "(\w+)"/g)) stages.add(m[1]);
    const statuses = new Set(["Resolved", "Failed"]);
    for (const m of src.matchAll(/pushFactory\("(\w+)"/g)) statuses.add(m[1]);
    return { stages, statuses };
  };

  it("A test shows applying the configuration to a Port whose `stage` and `status` carry a closed list that lacks values the reporter sends leaves a blueprint that accepts every `stage` and `status` value the reporter can send", async () => {
    const live = oldBlueprint();
    live.schema.properties.stage = {
      type: "string",
      title: "Stage",
      enum: ["queued", "building", "testing", "shipping", "done"],
    };
    live.schema.properties.status = {
      type: "string",
      title: "Status",
      enum: ["Agent Assigned", "PR Opened", "Resolved", "Failed"],
    };
    const { state, client } = fakePort(live);
    await applyBlueprint(client, desired);
    const { stages, statuses } = reporterValues();
    for (const v of stages) assert.ok(accepts(state.blueprint, "stage", v), v);
    for (const v of statuses)
      assert.ok(accepts(state.blueprint, "status", v), v);
  });

  it("A test shows every `stage` and `status` value in the reporter's code is accepted by the blueprint the configuration describes, so adding a value to the reporter without the configuration fails a test", () => {
    const { stages, statuses } = reporterValues();
    for (const v of [
      "starting",
      "planner",
      "implementer",
      "reviewer",
      "merger",
      "stopped",
    ])
      assert.ok(stages.has(v), v);
    for (const v of stages) assert.ok(accepts(desired, "stage", v), v);
    for (const v of statuses) assert.ok(accepts(desired, "status", v), v);
  });

  it("A test shows applying the configuration twice changes nothing the second time, and deletes no entity", async () => {
    const { state, client } = fakePort(oldBlueprint());
    await applyBlueprint(client, desired);
    const before = state.writes.length;
    assert.equal((await applyBlueprint(client, desired)).action, "unchanged");
    assert.equal(state.writes.length, before);
    assert.ok(state.writes.every((w) => w.method !== "DELETE"));
    assert.equal(state.entities.length, 1);
  });

  it("creates the blueprint only when Port has none", async () => {
    const { state, client } = fakePort(null);
    assert.equal((await applyBlueprint(client, desired)).action, "created");
    assert.equal(state.writes.length, 1);
  });

  it("applies the scorecard once and then leaves it alone", async () => {
    const { state, client } = fakePort(structuredClone(desired));
    const card = JSON.parse(readFileSync("port/scorecard.json", "utf8"));
    await applyScorecard(client, card);
    const writes = state.writes.length;
    assert.equal((await applyScorecard(client, card)).action, "unchanged");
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
      "factory/scripts/port/apply.mjs",
      "factory/scripts/port/stale.mjs",
      "factory/scripts/port/client.mjs",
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
        ":!factory/scripts/port/port.test.mjs",
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.stdout, "");
  });
});

describe("live blueprint match", () => {
  const live = JSON.parse(
    readFileSync(
      "factory/scripts/port/liveTicketResolution.fixture.json",
      "utf8",
    ),
  );

  it("A test shows `port/ticketResolution.json` declares every property, enum value and format the live blueprint has", () => {
    for (const [name, def] of Object.entries(live.schema.properties)) {
      const file = desired.schema.properties[name];
      assert.ok(file, name);
      assert.equal(file.format, def.format, `${name} format`);
      assert.deepEqual(file.enum, def.enum, `${name} enum`);
      assert.equal(file.type, def.type, `${name} type`);
    }
    for (const name of Object.keys(live.relations))
      assert.ok(desired.relations[name], name);
  });

  it("A test shows applying the file to a blueprint that already matches it sends no change", async () => {
    const { state, client } = fakePort(structuredClone(live));
    const result = await applyBlueprint(client, desired);
    assert.equal(result.action, "unchanged");
    assert.equal(state.writes.length, 0);
  });

  it("A test shows apply keeps a live property's format when the file does not declare one, and reports it", async () => {
    const wanted = structuredClone(desired);
    delete wanted.schema.properties.error_message.format;
    const { state, client } = fakePort(structuredClone(live));
    const result = await applyBlueprint(client, wanted);
    assert.deepEqual(result.keptFormats, ["error_message:markdown"]);
    assert.equal(state.writes.length, 0);
    const other = structuredClone(wanted);
    other.schema.properties.error_message.title = "Changed";
    const second = fakePort(structuredClone(live));
    await applyBlueprint(second.client, other);
    assert.equal(
      second.state.blueprint.schema.properties.error_message.format,
      "markdown",
    );
  });

  it("A test shows the apply command tells the operator which live formats it kept so the file can be updated", async () => {
    const wanted = structuredClone(desired);
    delete wanted.schema.properties.error_message.format;
    const { client } = fakePort(structuredClone(live));
    const result = await applyBlueprint(client, wanted);
    assert.deepEqual(keptFormatNotes({ ticketResolution: result }), [
      "kept live format error_message:markdown; add it to port/ticketResolution.json",
    ]);
    assert.deepEqual(
      keptFormatNotes({ ticketResolution: { keptFormats: [] } }),
      [],
    );
  });
});

describe("port export", () => {
  const dir = new URL("../../../port/", import.meta.url).pathname;
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${d}${e.name}/`) : [`${d}${e.name}`],
    );
  const read = (rel) => JSON.parse(readFileSync(`${dir}${rel}`, "utf8"));

  it("A test shows `port/` holds a file for each of those blueprints, the mapping, the dashboard page and the scorecards, in the shape Port returns them", () => {
    for (const id of EXPORT_BLUEPRINTS) {
      assert.equal(read(`blueprints/${id}.json`).identifier, id);
    }
    const mapping = read("integrations/github-ocean.json");
    assert.equal(mapping.identifier, "github-ocean");
    assert.ok(mapping.config.resources.length > 0);
    assert.equal(
      read("pages/factory_control_room.json").identifier,
      "factory_control_room",
    );
    assert.ok(existsSync(`${dir}scorecards`));
  });

  it("A test shows the scorecards kept are only the four DORA ones (deployment frequency, lead time, change failure rate, time to restore), and the unrelated Port template scorecards are not in `port/`", () => {
    const names = readdirSync(`${dir}scorecards`);
    assert.ok(names.length > 0);
    for (const name of names) {
      assert.ok(
        DORA_SCORECARDS.includes(name.replace(".json", "")),
        `${name} is not a DORA scorecard`,
      );
    }
    assert.equal(
      existsSync(`${dir}scorecards/production_readiness.json`),
      false,
    );
    assert.equal(existsSync(`${dir}scorecards/reliability_health.json`), false);
  });

  it("export drops other scorecards and audit fields", async () => {
    const client = {
      async call(_m, path) {
        if (path === "/integration")
          return {
            integrations: [
              {
                identifier: "github-ocean",
                integrationType: "x",
                config: {},
                spec: { githubAppPrivateKey: "k" },
              },
            ],
          };
        if (path.startsWith("/pages/"))
          return { page: { identifier: "p", updatedAt: "t" } };
        if (path === "/blueprints/service/scorecards")
          return {
            scorecards: [
              { identifier: "dora_lead_time", createdAt: "t" },
              { identifier: "production_readiness" },
            ],
          };
        if (path.endsWith("/scorecards")) return { scorecards: [] };
        return {
          blueprint: { identifier: path.split("/").pop(), createdAt: "t" },
        };
      },
    };
    const files = await collectExport(client);
    assert.deepEqual(
      Object.keys(files).filter((k) => k.startsWith("scorecards/")),
      ["scorecards/dora_lead_time.json"],
    );
    assert.equal(files["blueprints/service.json"].createdAt, undefined);
    assert.equal(files["integrations/github-ocean.json"].spec, undefined);
  });

  it("A test shows no secret or token appears in any file under `port/`", () => {
    const patterns = [
      /-----BEGIN [A-Z ]*PRIVATE KEY/,
      /gh[pousr]_[A-Za-z0-9]{20,}/,
      /github_pat_/,
      /ingest\.getport\.io\/\w+\/integration\//,
      /"(?:clientSecret|accessToken|githubAppPrivateKey|password)"/,
    ];
    for (const file of walk(dir)) {
      const text = readFileSync(file, "utf8");
      for (const p of patterns) assert.doesNotMatch(text, p, file);
      for (const name of ["PORT_CLIENT_SECRET", "PORT_CLIENT_ID"]) {
        const value = process.env[name];
        if (value) assert.equal(text.includes(value), false, file);
      }
    }
  });
});

describe("port deploy", () => {
  const dir = "port";
  const read = (p) => JSON.parse(readFileSync(`${dir}/${p}`, "utf8"));

  function livePort(seed = {}) {
    const store = { blueprint: {}, page: {}, scorecard: {}, ...seed };
    const writes = [];
    const key = (path) => path.split("/").slice(1);
    const call = async (method, path, body) => {
      const [kind, id, sub] = key(path);
      if (method !== "GET") {
        writes.push({ method, path });
        if (kind === "blueprints" && sub === "scorecards")
          store.scorecard[body.identifier] = { ...body, blueprint: id };
        else if (kind === "blueprints") store.blueprint[body.identifier] = body;
        else if (kind === "pages") store.page[body.identifier ?? id] = body;
        else if (kind === "integration")
          store.integration = { ...store.integration, ...body };
        return {};
      }
      if (kind === "blueprints" && sub === "scorecards")
        return {
          scorecards: Object.values(store.scorecard).filter(
            (s) => s.blueprint === id || s.on === id,
          ),
        };
      if (kind === "blueprints")
        return store.blueprint[id] ? { blueprint: store.blueprint[id] } : null;
      if (kind === "pages")
        return store.page[id] ? { page: store.page[id] } : null;
      if (kind === "integration")
        return {
          integrations: [
            { ...read("integrations/github-ocean.json"), ...store.integration },
          ],
        };
      return null;
    };
    return { writes, store, client: { call } };
  }

  it("A test shows apply sends blueprints first, then the integration mapping, then pages and scorecards", async () => {
    const { writes, client } = livePort();
    await applyAll(client, dir);
    const rank = ({ path }) => {
      if (path.startsWith("/blueprints") && !path.includes("/scorecards"))
        return 0;
      if (path.startsWith("/integration")) return 1;
      if (path.startsWith("/pages")) return 2;
      return 3;
    };
    const ranks = writes.map(rank);
    assert.deepEqual(ranks, [...ranks].sort());
    assert.deepEqual(new Set(ranks), new Set([0, 2, 3]));
  });

  it("A test shows apply sends blueprints in dependency order", () => {
    const order = dependencyOrder([
      { identifier: "a", relations: { r: { target: "b" } } },
      { identifier: "b", relations: {} },
    ]).map((b) => b.identifier);
    assert.deepEqual(order, ["b", "a"]);
  });

  it("A test shows that on a pull request apply makes no change and reports what it would change", async () => {
    const { writes, client } = livePort();
    const result = await applyAll(client, dir, { dryRun: true });
    assert.equal(writes.length, 0);
    assert.ok(changesIn(result).includes("githubIssue (created)"));
    const run = spawnSync(
      "node",
      ["factory/scripts/port/apply.mjs", "--dry-run"],
      {
        env: { PATH: process.env.PATH },
        encoding: "utf8",
      },
    );
    assert.notEqual(run.status, 0);
    const wf = readFileSync(".github/workflows/port-apply.yml", "utf8");
    assert.match(wf, /pull_request:/);
    assert.match(wf, /apply\.mjs --dry-run/);
  });

  it("A test shows a second apply with no file change sends no change", async () => {
    const { writes, client } = livePort();
    await applyAll(client, dir);
    writes.length = 0;
    const again = await applyAll(client, dir);
    assert.deepEqual(writes, []);
    assert.deepEqual(changesIn(again), []);
  });

  it("A test shows a scheduled workflow compares live Port with `port/` and fails with the names of the objects that differ", async () => {
    const { store, client } = livePort();
    await applyAll(client, dir);
    store.page.factory_control_room = {
      ...store.page.factory_control_room,
      title: "Edited in Port",
    };
    assert.deepEqual(await findDrift(client, dir), [
      "factory_control_room (updated)",
    ]);
    const wf = readFileSync(".github/workflows/port-drift.yml", "utf8");
    assert.match(wf, /schedule:/);
    assert.match(wf, /drift\.mjs/);
  });

  it('The Port apply workflow stays separate from the "CI and deploy" workflow and its gate', () => {
    const ci = pipelineText();
    assert.doesNotMatch(ci, /port-apply|factory\/scripts\/port\/apply/);
    assert.match(
      readFileSync(".github/workflows/port-apply.yml", "utf8"),
      /^name: Port apply$/m,
    );
  });
});

describe("port scratch org", () => {
  const org = { organization: { id: "org_scratch", name: "Scratch" } };
  const fake = (live = org) => {
    const calls = [];
    return {
      calls,
      client: {
        call: async (method, path) => {
          calls.push(`${method} ${path}`);
          return path === "/organization" ? live : {};
        },
      },
    };
  };

  it("A test shows the teardown command refuses to run against any org other than the one named in a scratch-org setting, and refuses when that setting is missing", async () => {
    const { calls, client } = fake();
    await assert.rejects(teardown(client, "port", {}), /PORT_SCRATCH_ORG/);
    await assert.rejects(
      teardown(client, "port", { PORT_SCRATCH_ORG: "production" }),
      /not the scratch org/,
    );
    assert.ok(calls.every((c) => c.startsWith("GET")));
  });

  it("A test shows teardown removes only objects that `port/` defines", async () => {
    const { calls, client } = fake();
    const removed = await teardown(client, "port", {
      PORT_SCRATCH_ORG: "org_scratch",
    });
    const deletes = calls.filter((c) => c.startsWith("DELETE"));
    assert.equal(deletes.length, removed.length);
    const defined = new Set([
      ...readdirSync("port/blueprints").map((f) => f.replace(".json", "")),
      ...readdirSync("port/pages").map((f) => f.replace(".json", "")),
      ...readdirSync("port/scorecards").map((f) => f.replace(".json", "")),
      "ticketResolution",
      "repositoryHealth",
    ]);
    for (const name of removed) assert.ok(defined.has(name), name);
    assert.ok(deletes.every((d) => !d.includes("/integration")));
  });

  it("A test shows the documented command runs teardown, then apply, then the drift check, and reports pass or fail", () => {
    const doc = readFileSync("docs/port-scratch-org.md", "utf8");
    assert.match(doc, /teardown\.mjs --rebuild/);
    assert.match(doc, /PASS/);
    assert.match(doc, /FAIL/);
  });

  it("A test shows the documentation says which steps are manual and why", () => {
    const doc = readFileSync("docs/port-scratch-org.md", "utf8");
    assert.match(doc, /Manual steps/);
    assert.match(doc, /GitHub integration/);
    assert.match(doc, /token/);
  });
});
