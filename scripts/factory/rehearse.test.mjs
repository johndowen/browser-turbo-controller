import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { repoFootprint } from "../../factory/scripts/checks/footprint.mjs";
import {
  allowlistProblems,
  bareModules,
  buildTree,
  builtTreeFootprintProblems,
  cleanGitEnv,
  factoryFiles,
  GENERATED_FILES,
  installedDir,
  installTarball,
  NEUTRAL_BASELINE_PATH,
  outsideDependencies,
  PACKAGE_EXPORTS,
  packTree,
  readmeProblems,
  readsOutside,
  rehearse,
  runStandalone,
  SOURCE_NOTE,
  secretScan,
  TREE_CI,
  testFilesIn,
  trackedProblems,
  treeProblems,
  vendorDependencies,
  workflowProblems,
} from "../../factory/scripts/factory/rehearse.mjs";

const realManifest = JSON.parse(
  readFileSync(new URL("./manifest.json", import.meta.url), "utf8"),
);
const repoRoot = new URL("../../", import.meta.url).pathname;
const repoSettings = JSON.parse(
  readFileSync(join(repoRoot, "factory.settings.json"), "utf8"),
);

function miniRepo(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "mini-repo-"));
  const files = {
    "factory/a.mjs": 'import { b } from "./b.mjs";\nexport const a = b;\n',
    "factory/b.mjs": "export const b = 1;\n",
    "factory/scripts/factory/factory.mjs":
      '#!/usr/bin/env node\nconsole.log("usage: factory <verb>");\n',
    "factory/a.test.mjs": 'import "./a.mjs";\n',
    "app/secret.mjs": "export const s = 1;\n",
    ...extra,
  };
  const manifest = { files: {} };
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
    manifest.files[path] = {
      class: path.startsWith("app/") ? "project" : "factory",
    };
  }
  writeFileSync(
    join(root, "factory.settings.json"),
    JSON.stringify({
      factoryPackage: {
        scope: "@example-owner",
        registry: "https://npm.pkg.github.com",
      },
    }),
  );
  mkdirSync(join(root, "scripts/factory"), { recursive: true });
  writeFileSync(
    join(root, "scripts/factory/manifest.json"),
    JSON.stringify(manifest),
  );
  const git = (...a) =>
    execFileSync("git", a, {
      cwd: root,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
      ),
    });
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x");
  mkdirSync(join(root, "node_modules"));
  return root;
}

function listAll(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? listAll(join(dir, e.name), base)
      : [join(dir, e.name).slice(base.length + 1)],
  );
}

describe("the extraction rehearsal", () => {
  it("builds the tree from the boundary only, with a note of the source commit", () => {
    const dest = mkdtempSync(join(tmpdir(), "tree-"));
    const files = buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest,
      commit: "abc123",
      settings: repoSettings,
    });
    const built = listAll(dest).filter(
      (p) => p !== SOURCE_NOTE && !GENERATED_FILES.includes(p),
    );
    assert.deepEqual(built.sort(), factoryFiles(realManifest));
    assert.deepEqual(built.sort(), [...files].sort());
    assert.equal(
      JSON.parse(readFileSync(join(dest, SOURCE_NOTE), "utf8")).sourceCommit,
      "abc123",
    );
    for (const [path, entry] of Object.entries(realManifest.files)) {
      if (entry.class !== "factory" && !GENERATED_FILES.includes(path))
        assert.ok(!existsSync(join(dest, path)));
    }
  });

  it("packs the tree, installs the tarball into an app copy with no factory folder and runs the command from node_modules", () => {
    const root = miniRepo();
    const seen = [];
    const result = rehearse({
      root,
      out: () => {},
      runTests: ({ tree, work }) => {
        seen.push({ tree, work });
        return { status: 0, out: "" };
      },
    });
    assert.equal(result.ok, true, result.error);
    assert.match(result.tarball, /software-factory-0\.0\.0\.tgz$/);
    assert.ok(existsSync(result.tarball));
    const pkg = join(
      result.app,
      "node_modules/@example-owner/software-factory",
    );
    assert.ok(existsSync(join(pkg, "factory/a.mjs")));
    assert.ok(!existsSync(join(result.app, "factory")));
    assert.ok(existsSync(join(result.app, "app/secret.mjs")));
    const deps = JSON.parse(
      readFileSync(join(result.fixture, "package.json"), "utf8"),
    ).dependencies;
    assert.ok(deps["@example-owner/software-factory"]);
    for (const cwd of [result.fixture, result.app]) {
      const r = spawnSync(join(cwd, "node_modules/.bin/factory"), [], {
        cwd,
        encoding: "utf8",
      });
      assert.match(r.stdout, /usage: factory/);
    }
    assert.equal(seen[0].tree, result.tree);
    assert.deepEqual(testFilesIn(["x.test.ts", "y.mjs"]), ["x.test.ts"]);
  });

  it("runs the tree's own install and tests in an empty directory with none of the application's files, no shared node_modules and no link back", () => {
    const work = mkdtempSync(join(tmpdir(), "standalone-"));
    const tree = join(work, "factory");
    mkdirSync(join(tree, "node_modules/dep"), { recursive: true });
    writeFileSync(join(tree, "package.json"), "{}\n");
    writeFileSync(join(tree, "node_modules/dep/x.js"), "");
    const calls = [];
    const res = runStandalone({
      tree,
      work,
      run: (cmd, args, cwd) => {
        calls.push({
          line: `${cmd} ${args[0]}`,
          cwd,
          entries: readdirSync(cwd),
        });
        return { status: 0, out: "" };
      },
    });
    assert.deepEqual(
      calls.map((c) => c.line),
      ["npm install", "npm test"],
    );
    for (const c of calls) {
      assert.equal(c.cwd, res.dir);
      assert.deepEqual(c.entries, ["package.json"]);
    }
    assert.notEqual(res.dir, tree);
  });

  it("fails when the installed package reads a file outside itself and the project", () => {
    const root = miniRepo({
      "factory/c.mjs":
        'export const x = new URL("../../outside.json", import.meta.url);\n',
    });
    const result = rehearse({
      root,
      out: () => {},
      runTests: () => assert.fail("must not run tests"),
    });
    assert.equal(result.ok, false);
    assert.match(
      result.error,
      /factory\/c\.mjs: reads "..\/..\/outside\.json"/,
    );
    const dir = mkdtempSync(join(tmpdir(), "pkg-"));
    writeFileSync(
      join(dir, "ok.mjs"),
      'import "./ok.mjs";\nimport "node:fs";\n',
    );
    assert.deepEqual(readsOutside(dir, ["ok.mjs"]), []);
  });

  it("fails when the tarball cannot be installed", () => {
    const result = rehearse({
      root: miniRepo(),
      out: () => {},
      run: () => ({ status: 1, out: "no registry" }),
      runTests: () => assert.fail("must not run tests"),
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /npm pack failed/);
  });

  it("this app's built tree carries the same prompts and gates as today", () => {
    const dest = mkdtempSync(join(tmpdir(), "tree-"));
    buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest,
      commit: "abc",
      settings: repoSettings,
    });
    for (const path of [
      "factory/.sandcastle/gates.ts",
      ...factoryFiles(realManifest).filter((p) => p.includes("/prompts/")),
    ]) {
      assert.deepEqual(
        readFileSync(join(dest, path)),
        readFileSync(join(repoRoot, path)),
        path,
      );
    }
    assert.ok(factoryFiles(realManifest).some((p) => p.includes("/prompts/")));
  });

  it("this app's installed package carries the same gates and prompts and runs its commands", () => {
    const work = mkdtempSync(join(tmpdir(), "installed-"));
    buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest: join(work, "tree"),
      commit: "abc",
      settings: repoSettings,
    });
    const project = join(work, "project");
    installTarball({
      tarball: packTree({ tree: join(work, "tree"), dest: work }),
      project,
    });
    const pkg = installedDir(
      project,
      `${repoSettings.factoryPackage.scope}/software-factory`,
    );
    for (const path of [
      "factory/.sandcastle/gates.ts",
      ...factoryFiles(realManifest).filter((p) => p.includes("/prompts/")),
    ]) {
      assert.deepEqual(
        readFileSync(join(pkg, path)),
        readFileSync(join(repoRoot, path)),
        path,
      );
    }
    const r = spawnSync(join(project, "node_modules/.bin/factory"), ["nope"], {
      cwd: project,
      encoding: "utf8",
    });
    assert.equal(r.status, 1);
    assert.match(
      r.stderr,
      /usage: factory <launch\|status\|group\|verify\|ship\|branch/,
    );
  });

  it("fails when a factory file depends on a file outside the boundary", () => {
    const root = miniRepo({
      "factory/c.mjs": 'import { s } from "../app/secret.mjs";\n',
    });
    const result = rehearse({
      root,
      out: () => {},
      runTests: () => assert.fail("must not run tests"),
    });
    assert.equal(result.ok, false);
    assert.match(
      result.error,
      /factory\/c\.mjs: depends on "..\/app\/secret\.mjs"/,
    );
    assert.deepEqual(
      outsideDependencies(["x.mjs"], () => 'const s = "import(\\"./q.js\\")";'),
      [],
    );
  });

  it("fails when the built tree fails its own tests", () => {
    const result = rehearse({
      root: miniRepo(),
      out: () => {},
      runTests: () => ({ status: 1, out: "boom" }),
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /boom/);
  });

  describe("the standalone tree as a whole repository", () => {
    const settings = JSON.parse(
      readFileSync(join(repoRoot, "factory.settings.json"), "utf8"),
    );
    const version = "1.2.3";
    const build = (commit = "abc123", root = repoRoot) => {
      const dest = mkdtempSync(join(tmpdir(), "tree-"));
      buildTree({
        manifest: realManifest,
        readFile: (p) => readFileSync(join(root, p)),
        dest,
        commit,
        settings,
        version,
      });
      return dest;
    };

    it("holds a neutral glossary baseline with no entries, while the app keeps its own", () => {
      const text = readFileSync(join(build(), NEUTRAL_BASELINE_PATH), "utf8");
      assert.deepEqual(
        text.split("\n").filter((l) => l.trim() && !l.startsWith("#")),
        [],
      );
      const own = readFileSync(
        join(repoRoot, "scripts/checks/glossary-baseline.txt"),
        "utf8",
      );
      assert.ok(own.split("\n").some((l) => l.includes("|")));
      assert.ok(!(NEUTRAL_BASELINE_PATH in realManifest.files));
    });

    it("holds a README, a proprietary notice, a package manifest and a CI workflow, and nothing outside the boundary", () => {
      const dest = build();
      const all = listAll(dest);
      for (const p of GENERATED_FILES) assert.ok(all.includes(p), p);
      assert.match(
        readFileSync(join(dest, "LICENSE"), "utf8"),
        /^PROPRIETARY NOTICE/,
      );
      const pkg = JSON.parse(readFileSync(join(dest, "package.json"), "utf8"));
      assert.equal(pkg.license, "UNLICENSED");
      const allowed = new Set([
        ...factoryFiles(realManifest),
        ...GENERATED_FILES,
        SOURCE_NOTE,
      ]);
      assert.deepEqual(
        all.filter((p) => !allowed.has(p)),
        [],
      );
    });

    it("holds no open-source licence and carries a proprietary notice", () => {
      const dest = build();
      const text = listAll(dest)
        .filter((p) => /(^|\/)(LICEN[SC]E|COPYING)/i.test(p))
        .map((p) => readFileSync(join(dest, p), "utf8"))
        .join("\n");
      assert.match(text, /PROPRIETARY NOTICE/);
      assert.doesNotMatch(
        text,
        /MIT License|Apache License|GNU General Public|BSD \d-Clause|Mozilla Public|ISC License|Permission is hereby granted/i,
      );
      const readme = readFileSync(join(dest, "README.md"), "utf8");
      assert.doesNotMatch(readme, /\bMIT\b|open.source/i);
    });

    it("has a publishable manifest naming the GitHub Packages registry, restricted access and the configured scope", () => {
      const pkg = JSON.parse(
        readFileSync(join(build(), "package.json"), "utf8"),
      );
      assert.notEqual(pkg.private, true);
      assert.equal(
        pkg.name,
        `${settings.factoryPackage.scope}/software-factory`,
      );
      assert.equal(pkg.publishConfig.registry, "https://npm.pkg.github.com");
      assert.equal(pkg.publishConfig.access, "restricted");
      assert.equal(pkg.license, "UNLICENSED");
      assert.deepEqual(pkg.bin, {
        factory: "factory/scripts/factory/factory.mjs",
      });
      assert.equal(pkg.engines.node, ">=22");
      assert.equal(pkg.version, version);
      assert.ok(pkg.exports);
    });

    it("stops the build with one line naming the field when the scope is missing", () => {
      for (const bad of [undefined, {}]) {
        assert.throws(
          () =>
            buildTree({
              manifest: realManifest,
              readFile: (p) => readFileSync(join(repoRoot, p)),
              dest: mkdtempSync(join(tmpdir(), "tree-")),
              commit: "x",
              settings: { ...settings, factoryPackage: bad },
            }),
          (e) =>
            !e.message.includes("\n") &&
            e.message.includes("factoryPackage.scope"),
        );
      }
    });

    it("packs exactly the factory files, the notice and licence, and no secret", () => {
      const dest = build();
      const out = execFileSync(
        "npm",
        ["pack", "--dry-run", "--json", "--ignore-scripts"],
        { cwd: dest, encoding: "utf8" },
      );
      const packed = JSON.parse(out)[0]
        .files.map((f) => f.path)
        .sort();
      const expected = [
        ...factoryFiles(realManifest),
        "LICENSE",
        "README.md",
        SOURCE_NOTE,
        "package.json",
      ].sort();
      assert.deepEqual(packed, expected);
      assert.ok(packed.includes("LICENSE"));
      for (const p of packed)
        assert.doesNotMatch(
          p,
          /(^|\/)\.env(?!\.example$)|secret\w*\.(json|txt)$|\.pem$/i,
        );
    });

    it("installs the packed tarball into an empty project and the factory command prints its usage", () => {
      const dest = build();
      const out = mkdtempSync(join(tmpdir(), "pack-"));
      const packed = JSON.parse(
        execFileSync(
          "npm",
          ["pack", "--json", "--ignore-scripts", "--pack-destination", out],
          { cwd: dest, encoding: "utf8" },
        ),
      )[0].filename;
      const project = mkdtempSync(join(tmpdir(), "empty-project-"));
      writeFileSync(
        join(project, "package.json"),
        '{"name":"p","private":true}',
      );
      execFileSync(
        "npm",
        [
          "install",
          join(out, packed),
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
        ],
        { cwd: project, encoding: "utf8" },
      );
      const r = spawnSync(join(project, "node_modules/.bin/factory"), [], {
        cwd: project,
        encoding: "utf8",
      });
      assert.equal(r.status, 1);
      assert.match(r.stderr, /usage: factory </);
    });

    it("refuses publishing with public access", () => {
      const dest = build();
      const r = spawnSync(
        "npm",
        ["publish", "--dry-run", "--access", "public"],
        { cwd: dest, encoding: "utf8" },
      );
      assert.notEqual(r.status, 0);
      assert.match(
        `${r.stdout}${r.stderr}`,
        /refusing to publish the factory with public access/,
      );
    });

    it("names no private detail outside the allowed list in the project config", () => {
      const settings = JSON.parse(
        readFileSync(join(repoRoot, "factory.settings.json"), "utf8"),
      );
      const { privateNames, allowed } = settings.treeReview;
      const names = new RegExp(`\\b(?:${privateNames.join("|")})\\b`);
      const dest = build();
      const hits = listAll(dest).filter(
        (p) =>
          !(p in allowed) && names.test(readFileSync(join(dest, p), "utf8")),
      );
      assert.deepEqual(hits, []);
      for (const [path, reason] of Object.entries(allowed)) {
        assert.ok(reason.length > 10, `${path} needs a reason`);
        assert.ok(listAll(dest).includes(path), `${path} is not in the tree`);
        assert.match(readFileSync(join(dest, path), "utf8"), names, path);
      }
    });

    it("runs the factory tests and the fixture ticket in CI with no network, tracker or agent calls", () => {
      const dest = build();
      const ci = readFileSync(
        join(dest, ".github/workflows/tree-ci.yml"),
        "utf8",
      );
      const pkg = JSON.parse(readFileSync(join(dest, "package.json"), "utf8"));
      assert.match(ci, /npm test/);
      assert.match(
        pkg.scripts.test,
        /factory\/\.sandcastle\/fixtureProject\.test\.ts/,
      );
      for (const t of testFilesIn(factoryFiles(realManifest))) {
        assert.ok(pkg.scripts.test.includes(t), t);
      }
      assert.doesNotMatch(
        ci,
        /secrets\.|GH_TOKEN|GITHUB_TOKEN|gh |claude|ANTHROPIC/,
      );
      assert.match(ci, /permissions:\n {2}contents: read/);
    });

    it("records the source commit and holds no secret, token or application file", () => {
      const dest = build("deadbeef");
      assert.equal(
        JSON.parse(readFileSync(join(dest, SOURCE_NOTE), "utf8")).sourceCommit,
        "deadbeef",
      );
      for (const p of listAll(dest)) {
        assert.doesNotMatch(
          p,
          /(^|\/)\.env(?!\.example)|^src\/|^api\/|^e2e\//,
          p,
        );
        const text = readFileSync(join(dest, p), "utf8");
        assert.doesNotMatch(
          text,
          /ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9-]{20,}|npm_[A-Za-z0-9]{30,}|BEGIN [A-Z ]*PRIVATE KEY/,
          p,
        );
      }
    });

    it("builds the same tree from a clean checkout and passes there", () => {
      const root = miniRepo();
      const clone = mkdtempSync(join(tmpdir(), "clean-"));
      execFileSync("git", ["clone", "-q", root, clone], {
        env: Object.fromEntries(
          Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
        ),
      });
      mkdirSync(join(clone, "node_modules"));
      const run = (r) => {
        const out = [];
        const result = rehearse({
          root: r,
          out: (l) => out.push(l),
          runTests: () => ({ status: 0, out: "" }),
        });
        assert.equal(result.ok, true);
        return listAll(result.tree);
      };
      assert.deepEqual(run(clone), run(root));
      assert.ok(run(clone).includes("README.md"));
    });
  });
});

describe("the built factory tree is clean", () => {
  const build = () => {
    const dest = mkdtempSync(join(tmpdir(), "tree-"));
    buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest,
      commit: "abc123",
      settings: repoSettings,
    });
    return dest;
  };
  const sh = (cmd, args, cwd) => {
    const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };

  it("names no top-level folder, workspace package or vendor of the project, and fails when a file does", () => {
    const tree = build();
    const args = { tree, manifest: realManifest.files, settings: repoSettings };
    assert.deepEqual(builtTreeFootprintProblems(args), []);
    writeFileSync(
      join(tree, "factory/scripts/leak.mjs"),
      `read("${repoSettings.vendors[0]}")`,
    );
    const leaky = {
      ...realManifest.files,
      "factory/scripts/leak.mjs": { class: "factory", reason: "x" },
    };
    assert.equal(
      builtTreeFootprintProblems({ ...args, manifest: leaky }).length,
      1,
    );
  });

  it("holds only its own CI and workflows projects call", () => {
    const tree = build();
    assert.deepEqual(workflowProblems(tree), []);
    for (const f of readdirSync(join(tree, ".github/workflows"))) {
      const p = `.github/workflows/${f}`;
      assert.ok(p === TREE_CI || /^factory-.*\.yml$/.test(f), p);
    }
  });

  it("classes the project caller workflows as project and the reusable ones as factory", () => {
    for (const f of ["ci", "gardener", "pr-body", "triage-idea"])
      assert.equal(
        realManifest.files[`.github/workflows/${f}.yml`].class,
        "project",
      );
    for (const f of ["ci", "gardener", "pr-body", "smoke"])
      assert.equal(
        realManifest.files[`.github/workflows/factory-${f}.yml`].class,
        "factory",
      );
  });

  it("rejects a tree workflow that is not callable or names a missing file", () => {
    const tree = build();
    writeFileSync(
      join(tree, ".github/workflows/own.yml"),
      "on:\n  push:\njobs:\n  a:\n    uses: ./.github/workflows/deploy.yml\n",
    );
    assert.equal(workflowProblems(tree).length, 2);
  });

  it("has a root .gitignore for dependencies, build output and local environment files", () => {
    const tree = build();
    assert.deepEqual(
      treeProblems(tree).filter((p) => /gitignore/.test(p)),
      [],
    );
    writeFileSync(join(tree, ".gitignore"), "dist/\n");
    assert.match(treeProblems(tree).join("\n"), /node_modules/);
  });

  it("ignores no shipped file, ignores real environment files, and stages exactly the built files", () => {
    const tree = build();
    const shipped = JSON.parse(
      readFileSync(join(tree, "package.json"), "utf8"),
    ).files;
    assert.ok(shipped.includes("factory/.sandcastle/.env.example"));
    const ignored = (p) =>
      spawnSync("git", ["check-ignore", "-q", "--no-index", p], {
        cwd: tree,
        env: cleanGitEnv(),
      }).status === 0;
    spawnSync("git", ["init", "-q"], { cwd: tree, env: cleanGitEnv() });
    for (const p of shipped.filter((f) => !f.endsWith("/")))
      assert.equal(ignored(p), false, `${p} is ignored`);
    assert.equal(ignored("factory/.sandcastle/.env.example"), false);
    assert.equal(ignored(".env"), true);
    assert.equal(ignored(".env.local"), true);
    rmSync(join(tree, ".git"), { recursive: true });
    assert.deepEqual(trackedProblems(tree), []);
    writeFileSync(join(tree, ".gitignore"), "node_modules/\n.env.*\n");
    assert.match(trackedProblems(tree).join("\n"), /env\.example.*missing/);
  });

  it("builds a README that says the tree is generated and where changes go", () => {
    const text = readFileSync(join(build(), "README.md"), "utf8");
    const head = text.split("\n").slice(0, 6).join("\n");
    assert.match(head, /generated/);
    assert.match(head, /FACTORY_SOURCE\.json/);
    assert.match(head, /overwritten by the next refresh/);
    assert.match(head, /#836/);
    const tree = build();
    writeFileSync(join(tree, "README.md"), "# x\n");
    assert.match(readmeProblems(tree).join("\n"), /README/);
    assert.deepEqual(readmeProblems(build()), []);
  });

  it("scans clean with gitleaks, and still reports a new secret", () => {
    const tree = build();
    assert.deepEqual(secretScan(tree, sh), []);
    const target = join(tree, "factory/scripts/factory/rehearse.mjs");
    writeFileSync(
      target,
      `${readFileSync(target, "utf8")}\nconst api_key = "${["9f8e7d6c", "5b4a3928", "1706f5e4", "d3c2b1a0"].join("")}";\n`,
    );
    assert.equal(secretScan(tree, sh).length, 1);
  });

  it("allowlists only files in the tree, each with a reason, none from the app's history", () => {
    const tree = build();
    assert.deepEqual(allowlistProblems(tree), []);
    const text = readFileSync(join(tree, ".gitleaksignore"), "utf8");
    assert.doesNotMatch(text, /[0-9a-f]{40}|packages\//);
    writeFileSync(
      join(tree, ".gitleaksignore"),
      "gone/file.ts:generic-api-key:1\n",
    );
    assert.equal(allowlistProblems(tree).length, 2);
  });

  it("runs the secret scan in the tree's CI", () => {
    const text = readFileSync(join(build(), TREE_CI), "utf8");
    assert.match(text, /gitleaks detect/);
  });
});

describe("the installed factory package declares and carries what it needs", () => {
  const modulesDir = join(repoRoot, "node_modules");
  const built = () => {
    const dest = mkdtempSync(join(tmpdir(), "pkg-tree-"));
    const files = buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest,
      commit: "abc123",
      settings: repoSettings,
      modulesDir,
    });
    return { dest, files };
  };
  const read = (p) => readFileSync(join(repoRoot, p), "utf8");

  it("declares every bare module its shipped files import", () => {
    const { dest, files } = built();
    const pkg = JSON.parse(readFileSync(join(dest, "package.json"), "utf8"));
    const imported = bareModules(files, read);
    assert.ok(imported.length > 0);
    for (const name of imported)
      assert.ok(
        pkg.dependencies?.[name],
        `${name} is not a declared dependency`,
      );
    assert.deepEqual(
      [...pkg.bundleDependencies].sort(),
      Object.keys(pkg.dependencies).sort(),
    );
  });

  it("imports no package of the project and no test library at runtime", () => {
    const { files } = built();
    const own = repoFootprint({
      manifest: realManifest.files,
      settings: repoSettings,
    }).packages;
    const runtime = files.filter((f) => !/\.test\.(?:mjs|ts)$/.test(f));
    const imported = bareModules(runtime, read);
    assert.ok(!imported.includes("vitest"));
    for (const name of own) assert.ok(!imported.includes(name), name);
  });

  it("exposes the command line, the config reader and the package-root helper and nothing private", () => {
    const { dest } = built();
    const pkg = JSON.parse(readFileSync(join(dest, "package.json"), "utf8"));
    assert.deepEqual(pkg.exports, PACKAGE_EXPORTS);
    assert.deepEqual(Object.keys(pkg.exports).sort(), [
      "./cli",
      "./config",
      "./package-root",
      "./package.json",
    ]);
    for (const target of Object.values(pkg.exports)) {
      assert.ok(existsSync(join(dest, target)), target);
      assert.ok(!/test|\.sandcastle|checks/.test(target), target);
    }
  });

  it("installs from the tarball into a clean project: the loop and the sandbox entry points resolve and the patch is in effect", () => {
    const { dest } = built();
    vendorDependencies({
      names: Object.keys(
        JSON.parse(readFileSync(join(dest, "package.json"), "utf8"))
          .dependencies,
      ),
      modulesDir,
      tree: dest,
    });
    const work = mkdtempSync(join(tmpdir(), "pkg-install-"));
    const tarball = packTree({ tree: dest, dest: work });
    const project = join(work, "clean");
    installTarball({ tarball, project });
    const deps = JSON.parse(
      readFileSync(join(project, "package.json"), "utf8"),
    ).dependencies;
    assert.deepEqual(Object.keys(deps), [
      `${repoSettings.factoryPackage.scope}/software-factory`,
    ]);
    const pkgDir = installedDir(
      project,
      `${repoSettings.factoryPackage.scope}/software-factory`,
    );
    assert.ok(existsSync(join(pkgDir, ".sandcastle/main.ts")));
    const probe = join(pkgDir, "probe.mjs");
    writeFileSync(
      probe,
      [
        'import { readFileSync } from "node:fs";',
        'import { fileURLToPath } from "node:url";',
        'for (const e of ["", "/sandboxes/docker", "/sandboxes/seatbelt", "/sandboxes/bwrap"])',
        '  await import("@ai-hero/sandcastle" + e);',
        'const f = fileURLToPath(import.meta.resolve("@ai-hero/sandcastle/sandboxes/seatbelt"));',
        'if (!readFileSync(f, "utf8").includes("org.chromium.")) process.exit(2);',
      ].join("\n"),
    );
    const res = spawnSync("node", [probe], {
      cwd: project,
      encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
  });

  it("runs in a project with no factory/ folder: the checks, the secret scan and the loop start read the project's own files", () => {
    const { dest } = built();
    vendorDependencies({
      names: Object.keys(
        JSON.parse(readFileSync(join(dest, "package.json"), "utf8"))
          .dependencies,
      ),
      modulesDir,
      tree: dest,
    });
    const work = mkdtempSync(join(tmpdir(), "pkg-project-"));
    const project = join(work, "project");
    installTarball({ tarball: packTree({ tree: dest, dest: work }), project });
    const pkgDir = installedDir(
      project,
      `${repoSettings.factoryPackage.scope}/software-factory`,
    );
    cpSync(join(pkgDir, "factory/fixture-project"), project, {
      recursive: true,
      filter: (src) => !src.endsWith("fixture-project/package.json"),
    });
    renameSync(join(project, "gitignore"), join(project, ".gitignore"));
    writeFileSync(join(project, "README.md"), "# project\n");
    mkdirSync(join(project, "scripts/factory"), { recursive: true });
    for (const f of ["manifest.json", "README.md"])
      cpSync(
        join(repoRoot, "scripts/factory", f),
        join(project, "scripts/factory", f),
      );
    assert.ok(!existsSync(join(project, "factory")));
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
    );
    const sh = (cmd, args, extra = {}) =>
      spawnSync(cmd, args, {
        cwd: project,
        encoding: "utf8",
        env: { ...env, ...extra },
        timeout: 120_000,
      });
    sh("git", ["init", "-q"]);
    sh("git", ["add", "-A"]);
    sh("git", [
      "-c",
      "user.email=t@t",
      "-c",
      "user.name=t",
      "commit",
      "-qm",
      "x",
    ]);

    const checks = sh("node", [join(pkgDir, "factory/scripts/checks/run.mjs")]);
    assert.ok(
      checks.status === 0 || checks.status === 1,
      `check:repo crashed: ${checks.stderr}`,
    );
    assert.doesNotMatch(checks.stderr, /ENOENT|\n\s+at /);
    assert.doesNotMatch(checks.stdout + checks.stderr, /scandir|ENOENT/);

    if (!spawnSync("gitleaks", ["version"], { stdio: "ignore" }).error) {
      const secrets = sh("node", [
        join(pkgDir, "factory/scripts/ci/secret-scan.mjs"),
      ]);
      assert.equal(secrets.status, 0, secrets.stdout + secrets.stderr);
    }

    const loop = sh(join(modulesDir, ".bin/tsx"), [
      join(pkgDir, ".sandcastle/main.ts"),
    ]);
    const out = loop.stdout + loop.stderr;
    assert.doesNotMatch(out, /ENOENT|factory\.settings\.json/);
    assert.match(out, /preflight:/, "the loop reached its start-up checks");

    const probe = join(project, "smoke-probe.mts");
    writeFileSync(
      probe,
      `import { smokeBlockers } from ${JSON.stringify(join(pkgDir, "factory/.sandcastle/smoke.ts"))};
const problems = await smokeBlockers();
console.log("SMOKE " + JSON.stringify(problems));
`,
    );
    const smoke = sh(join(modulesDir, ".bin/tsx"), [probe]);
    assert.match(
      smoke.stdout,
      /SMOKE \[\]/,
      `loop start-up stages broke: ${smoke.stdout}${smoke.stderr}`,
    );
    assert.ok(existsSync(join(project, ".sandcastle/rendered/plan-prompt.md")));
  });
});
