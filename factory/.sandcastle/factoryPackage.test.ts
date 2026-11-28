import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  factoryPackageEnv,
  pinsFactoryPackage,
  readTokenProblem,
} from "./factoryPackage.ts";
import { problemsFor } from "./preflight.ts";
import { sandboxEnv } from "./sandbox.ts";

const CONFIG = { scope: "@acme", registry: "https://npm.pkg.example.com" };
const CANARY = "ghp_canary-read-token-5c1e";

describe("a sandbox installs the private factory package", () => {
  it("is given the token for the GitHub Packages registry", () => {
    const env = factoryPackageEnv(CANARY, CONFIG);
    assert.equal(env.FACTORY_READ_TOKEN, CANARY);
    assert.equal(env["npm_config_//npm.pkg.example.com/:_authToken"], CANARY);
  });

  it("is given nothing without the token", () => {
    assert.deepEqual(factoryPackageEnv(undefined, CONFIG), {});
    assert.deepEqual(factoryPackageEnv("  ", CONFIG), {});
  });

  it("reaches the sandbox environment", () => {
    const hooks = { sandboxEnv: () => factoryPackageEnv(CANARY, CONFIG) };
    assert.equal(
      sandboxEnv(4174, undefined, undefined, hooks).FACTORY_READ_TOKEN,
      CANARY,
    );
  });
});

describe("preflight on the read token", () => {
  const pinned = '{"devDependencies":{"@acme/software-factory":"0.1.0"}}';
  it("detects a pinned package", () => {
    assert.equal(pinsFactoryPackage(pinned, CONFIG), true);
    assert.equal(pinsFactoryPackage("{}", CONFIG), false);
  });
  it("runs as before without a pin and without the token", () => {
    assert.equal(readTokenProblem(false, undefined), null);
  });
  it("names the variable when a pin has no token", () => {
    assert.match(readTokenProblem(true, "") ?? "", /FACTORY_READ_TOKEN/);
    assert.equal(readTokenProblem(true, CANARY), null);
  });
  it("is one preflight problem line", () => {
    assert.ok(!(readTokenProblem(true, "") ?? "").includes("\n"));
    const facts = {
      branch: "feature/x",
      dirty: false,
      containsOriginMain: true,
      githubToken: "ok",
      claudeAuth: true,
      sandbox: "seatbelt",
      readTokenProblem: readTokenProblem(true, ""),
    } as const;
    const lines = problemsFor(facts, "img").filter((l) =>
      l.includes("FACTORY_READ_TOKEN"),
    );
    assert.equal(lines.length, 1);
  });
});
