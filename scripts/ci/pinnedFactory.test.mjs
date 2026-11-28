import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const config = JSON.parse(readFileSync("factory.settings.json", "utf8"));
const NAME = `${config.factoryPackage.scope}/software-factory`;
const workflows = readdirSync(".github/workflows")
  .filter((f) => f.endsWith(".yml"))
  .map((f) => [f, readFileSync(`.github/workflows/${f}`, "utf8")]);
const SECRET_SCAN_NEEDS_ITS_RULES_FILE = /^.*secret-scan\.mjs.*$/gm;
const FROM_FOLDER = /(^|[^A-Za-z0-9_/.@*-])factory\/(scripts|\.sandcastle)/;

describe("this app runs on one pinned release of the factory package", () => {
  it("depends on an exact published version", () => {
    const pinned = pkg.devDependencies[NAME];
    assert.match(pinned, /^\d+\.\d+\.\d+$/);
  });

  it("names the same version in the project config, the dependency and every pinned workflow call", () => {
    const version = pkg.devDependencies[NAME];
    assert.equal(config.factoryPackage.version, version);
    const calls = workflows.flatMap(([file, text]) =>
      [
        ...text.matchAll(/software-factory\/\.github\/workflows\/\S+@(\S+)/g),
      ].map((m) => [file, m[1]]),
    );
    assert.ok(calls.length >= 3);
    for (const [file, ref] of calls) assert.equal(ref, `v${version}`, file);
  });

  it("installs the package in every workflow that runs a factory script", () => {
    for (const [file, text] of workflows) {
      if (!text.includes('"$FACTORY_DIR/scripts')) continue;
      if (file.startsWith("factory-") || file === "deploy.yml") continue;
      assert.match(
        text,
        /npm install "\$scope\/software-factory@\$version"/,
        file,
      );
    }
  });

  it("uses the repository's existing package secret and no other", () => {
    const secrets = new Set(
      workflows.flatMap(([, text]) =>
        [...text.matchAll(/secrets\.(FACTORY_\w+)/g)].map((m) => m[1]),
      ),
    );
    for (const name of secrets)
      assert.ok(
        ["FACTORY_PACKAGES_TOKEN", "FACTORY_PACKAGES_READ_TOKEN"].includes(
          name,
        ),
        name,
      );
    assert.ok(config.ci.install.includes("factory-package/.npmrc"));
  });

  it("runs no command, hook or workflow from the in-repo factory folder", () => {
    const texts = [
      ...Object.entries(pkg.scripts).map(([k, v]) => [`script ${k}`, v]),
      ["lefthook.yml", readFileSync("lefthook.yml", "utf8")],
      ...workflows.map(([f, t]) => [f, t]),
    ];
    for (const [where, text] of texts)
      assert.doesNotMatch(
        text.replace(SECRET_SCAN_NEEDS_ITS_RULES_FILE, ""),
        FROM_FOLDER,
        where,
      );
    assert.equal(pkg.scripts.factory, "factory");
    assert.match(
      pkg.scripts.sandcastle,
      /node_modules\/@[^/]+\/software-factory\//,
    );
  });
});
