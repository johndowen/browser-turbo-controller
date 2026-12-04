import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";

const dir = ".github/workflows";
const read = (f) => {
  try {
    return readFileSync(`${dir}/${f}`, "utf8");
  } catch {
    return "";
  }
};
const load = (f) => parse(read(f) || "{}");
const ci = load("ci.yml");
const approval = load("approval.yml");
const RUNNER = `\${{ vars.FACTORY_RUNNER || 'ubuntu-latest' }}`;
const pinned = JSON.parse(readFileSync("factory.settings.json", "utf8"))
  .factoryPackage.version;
const cmp = (a, b) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

describe("921-S1 ci.yml runs on pull_request without labeled", () => {
  it("921-S1 types are opened, synchronize and reopened", () => {
    assert.deepEqual(ci.on.pull_request.types, [
      "opened",
      "synchronize",
      "reopened",
    ]);
  });
});

describe("921-S2 approval.yml promotes without a second CI run", () => {
  it("921-S2 runs on labeled owner-approved, calls factory-approval at the pinned version, dispatches ci.yml on main", () => {
    assert.deepEqual(approval.on?.pull_request?.types, ["labeled"]);
    const jobs = Object.entries(approval.jobs ?? {});
    const call = jobs.find(([, j]) =>
      String(j.uses).includes("factory-approval.yml"),
    );
    assert.ok(call, "a job calls factory-approval.yml");
    assert.ok(
      String(call[1].uses).endsWith(`@v${pinned}`),
      "at the pinned version",
    );
    assert.match(JSON.stringify(approval.jobs), /owner-approved/);
    const d = jobs.find(([, j]) =>
      (j.steps ?? []).some(
        (s) =>
          /gh workflow run ci\.yml --ref main/.test(s.run ?? "") &&
          /sha=/.test(s.run),
      ),
    );
    assert.ok(d, "a job dispatches ci.yml on main with sha");
    assert.equal(d[1].permissions?.actions, "write");
    assert.match(String(d[1].if), /promoted/);
  });
});

describe("921-S3 one factory version, at least 0.6.88", () => {
  it("921-S3 package.json, factory.settings.json and every workflow agree", () => {
    const versions = new Set([
      JSON.parse(readFileSync("package.json", "utf8")).devDependencies?.[
        "@johndowen/software-factory"
      ] ??
        JSON.parse(readFileSync("package.json", "utf8")).dependencies[
          "@johndowen/software-factory"
        ],
      pinned,
    ]);
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".yml"))) {
      for (const m of read(f).matchAll(
        /software-factory\/\.github\/workflows\/[\w.-]+@v([\d.]+)/g,
      ))
        versions.add(m[1]);
    }
    assert.equal(versions.size, 1, [...versions].join(","));
    assert.ok(cmp([...versions][0], "0.6.88") >= 0);
    assert.ok(
      read("approval.yml").includes("factory-approval.yml"),
      "approval.yml exists",
    );
  });
});

describe("921-S4 production jobs only on workflow_dispatch", () => {
  it("921-S4 build, deploy and smoke require workflow_dispatch", () => {
    for (const n of ["production-build", "deploy", "smoke"]) {
      assert.match(
        String(ci.jobs[n].if),
        /github\.event_name == 'workflow_dispatch'/,
        n,
      );
    }
  });
});

describe("921-S5 every job on the factory runner", () => {
  it("921-S5 every non-reusable job uses FACTORY_RUNNER", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".yml"))) {
      for (const [name, job] of Object.entries(load(f).jobs ?? {})) {
        if (job.uses) continue;
        assert.equal(job["runs-on"], RUNNER, `${f}:${name}`);
      }
    }
  });
});
