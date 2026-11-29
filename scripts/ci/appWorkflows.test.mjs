import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { renderProjectPrompt } from "../../node_modules/@johndowen/software-factory/factory/.sandcastle/promptSlots.ts";
import { precommitCommands } from "../../node_modules/@johndowen/software-factory/factory/scripts/ci/precommit.mjs";
import { readProjectConfig } from "../../node_modules/@johndowen/software-factory/factory/scripts/config/projectConfig.mjs";
import { stepsFor } from "../../node_modules/@johndowen/software-factory/factory/scripts/factory/verify-export.mjs";

const text = (name) => readFileSync(`.github/workflows/${name}`, "utf8");

describe("this project's pipeline and workflows", () => {
  it("every test file under api/ is run by the API job, which has no browser and no condition", () => {
    const script = JSON.parse(readFileSync("package.json", "utf8")).scripts[
      "test:api"
    ];
    const globs = [...(script ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const files = readdirSync("api", { recursive: true })
      .map((f) => `api/${f}`.replaceAll("\\", "/"))
      .filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f));
    assert.ok(files.length > 0);
    for (const file of files)
      assert.ok(
        globs.some((g) => path.matchesGlob(file, g)),
        `${file} is not run by the API job (pnpm test:api)`,
      );
    const ci = text("ci.yml");
    const job = /^ {2}api:\n([\s\S]*?)(?=^ {2}\w+:\n)/m.exec(ci)?.[1] ?? "";
    assert.match(job, /pnpm test:api/);
    assert.doesNotMatch(job, /^ {4}if:|playwright|browser/im);
  });

  it("the gate fails when the API job fails, is skipped or is cancelled, and deploy needs it", () => {
    const ci = text("ci.yml");
    assert.match(ci, /^ {2}gate:\n[\s\S]*?needs: \[checks, api\]/m);
    assert.match(ci, /\$API_RESULT" != "success"/);
    assert.match(ci, /^ {2}deploy:\n[\s\S]*?needs: \[checks, api, gate\]/m);
  });

  it("the gate passes the browser scope so skipped browser jobs are not required", () => {
    assert.match(
      text("ci.yml"),
      /scope\.mjs" gate .*outputs\.app.*outputs\.factory.*outputs\.browser/,
    );
  });

  it("the Incidents workflow grants checks: read so fix-merged can read a merged pull request's checks", () => {
    const head = text("incidents.yml").split(/^jobs:/m)[0];
    assert.match(head, /^permissions:\n(?: {2}.*\n)*? {2}checks: read$/m);
  });

  it("the merger does not rerun the full serial CI, the verify script does", () => {
    const merge = renderProjectPrompt("merge");
    assert.ok(merge.includes("Never run `pnpm ci:all`"));
    assert.ok(!/run `pnpm ci:all` once/.test(merge));
    assert.ok(
      readFileSync("factory.settings.json", "utf8").includes("pnpm ci:all"),
    );
    assert.ok(stepsFor(readProjectConfig()).includes("pnpm ci:all"));
  });

  it("is defined once, in door.mjs, and no workflow holds a copy", () => {
    assert.match(
      readFileSync(
        "node_modules/@johndowen/software-factory/factory/scripts/ci/door.mjs",
        "utf8",
      ),
      /const ONE_WAY_RULES/,
    );
    const all = ["ci.yml", "deploy.yml", "pr-body.yml", "gardener.yml"]
      .map(text)
      .join("\n");
    assert.doesNotMatch(all, /ONE_WAY_RULES|migrations\?|one-way/);
  });

  it("the package, the config and every workflow call name one exact released version", () => {
    const wanted = JSON.parse(readFileSync("factory.settings.json", "utf8"))
      .factoryPackage.version;
    assert.match(
      wanted,
      /^\d+\.\d+\.\d+$/,
      "the config names an exact version",
    );
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.equal(
      pkg.devDependencies["@johndowen/software-factory"] ??
        pkg.dependencies["@johndowen/software-factory"],
      wanted,
    );
    const callers = ["ci.yml", "pr-body.yml", "gardener.yml"]
      .map(text)
      .join("\n");
    const tags = [
      ...callers.matchAll(/software-factory\/\.github\/workflows\/\S+@(\S+)/g),
    ].map((m) => m[1]);
    assert.ok(tags.length >= 4, "ci, smoke, pr-body and gardener are called");
    assert.deepEqual([...new Set(tags)], [`v${wanted}`]);
    assert.match(text("deploy.yml"), /workflow_call:[\s\S]*config:/);
  });

  it("no command, hook, check or workflow runs anything from a factory/ folder of this repository", () => {
    const workflows = readdirSync(".github/workflows").map(text);
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const places = [
      ...workflows,
      readFileSync("lefthook.yml", "utf8"),
      readFileSync("knip.json", "utf8"),
      readFileSync("factory.settings.json", "utf8"),
      ...Object.values(pkg.scripts),
    ];
    const local = /(?<![\w@/.-])(?:\.\/)?factory\/(?:scripts|\.sandcastle)/;
    for (const place of places) assert.doesNotMatch(place, local);
    assert.equal(existsSync("factory"), false);
    assert.equal(existsSync(".sandcastle/main.ts"), false);
  });

  it("runs only the half a change touches", () => {
    const f = precommitCommands(["docs/owner-rules.md"]);
    assert.ok(f.includes("pnpm test:factory"));
    assert.ok(!f.includes("pnpm test:coverage"));
    const a = precommitCommands(["src/ui/a.ts"]);
    assert.ok(a.includes("pnpm test:coverage"));
    assert.ok(!a.includes("pnpm test:factory"));
    assert.ok(
      precommitCommands(["pnpm-lock.yaml"]).includes("pnpm test:factory"),
    );
  });
});

describe("dependabot configuration", () => {
  it("the package registry logs in with the Dependabot secret that exists, FACTORY_READ_TOKEN", () => {
    const yml = readFileSync(".github/dependabot.yml", "utf8");
    const names = [...yml.matchAll(/\$\{\{\s*secrets\.(\w+)\s*\}\}/g)].map(
      (m) => m[1],
    );
    assert.deepEqual(names, ["FACTORY_READ_TOKEN"]);
  });
});
