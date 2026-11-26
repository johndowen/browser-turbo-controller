import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { hooks } from "./project/hooks.ts";
import { hooksPathFrom, noHooks } from "./projectHooks.ts";
import { sandboxEnv } from "./sandbox.ts";
import { trackedFiles } from "./trackedFiles.ts";

const spotify = (key: string) =>
  key.startsWith("SPOTIFY_LOOKUP_CLIENT_")
    ? "canary-value-0123456789"
    : undefined;

describe("the factory core takes the Rider app's code from project hooks", () => {
  it("runs with no Spotify, Apple Music or build keys when no hooks are present", () => {
    const env = sandboxEnv(4174, undefined, spotify, noHooks);
    assert.deepEqual(env, { E2E_PORT: "4174" });
    assert.equal(noHooks.buildEnv, undefined);
  });

  it("this project's hooks reproduce the same sandbox and build environment", () => {
    const env = sandboxEnv(4174, undefined, spotify, hooks);
    assert.deepEqual(env, {
      E2E_PORT: "4174",
      SPOTIFY_LOOKUP_CLIENT_ID: "canary-value-0123456789",
      SPOTIFY_LOOKUP_CLIENT_SECRET: "canary-value-0123456789",
    });
    assert.deepEqual(hooks.buildEnv?.(), {
      VITE_SPOTIFY_CLIENT_ID: "e2e-client",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_test_e2e",
    });
  });

  it("the hooks still pass nothing unless both lookup-only values are set", () => {
    const onlyId = (k: string) =>
      k.endsWith("ID") ? "x1234567890" : undefined;
    assert.deepEqual(hooks.sandboxEnv?.(onlyId), {});
  });

  it("the settings file names this project's hooks module", () => {
    assert.equal(
      hooksPathFrom(readFileSync("factory.settings.json", "utf8")),
      ".sandcastle/project/hooks.ts",
    );
    assert.throws(() => hooksPathFrom('{"projectHooks": 3}'), /projectHooks/);
  });

  it("no core file imports the project hooks, Spotify or Apple Music code", () => {
    const core = [
      ".sandcastle/sandbox.ts",
      ".sandcastle/projectHooks.ts",
      ".sandcastle/smoke.ts",
      ".sandcastle/loop.ts",
    ];
    for (const file of core) {
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /spotify|apple-?music|\.\/project\//i,
        file,
      );
    }
    const factoryOnly = trackedFiles().filter(
      (f) =>
        f.startsWith(".sandcastle/") && !f.startsWith(".sandcastle/project/"),
    );
    assert.ok(factoryOnly.includes(".sandcastle/sandbox.ts"));
  });
});
