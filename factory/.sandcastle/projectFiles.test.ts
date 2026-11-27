import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { factoryFile } from "../scripts/packageRoot.mjs";
import { loadProjectHooks } from "./projectHooks.ts";
import { BASELINE_DIR, PROMPT_NAMES, renderAllPrompts } from "./promptSlots.ts";

function project(): string {
  const dir = mkdtempSync(join(tmpdir(), "project-"));
  mkdirSync(join(dir, "layers"));
  writeFileSync(
    join(dir, "layers/project.Dockerfile"),
    "RUN echo project-layer-marker\n",
  );
  writeFileSync(
    join(dir, "factory.settings.json"),
    JSON.stringify({
      imageProjectLayer: "layers/project.Dockerfile",
      projectHooks: "hooks.mjs",
    }),
  );
  writeFileSync(
    join(dir, "hooks.mjs"),
    'export const hooks = { buildEnv: () => ({ FROM: "project" }) };\n',
  );
  return dir;
}

describe("the factory's own files come from the package root and the project's from the working directory", () => {
  const start = process.cwd();
  let dir = "";
  beforeEach(() => {
    dir = project();
    process.chdir(dir);
  });
  afterEach(() => process.chdir(start));

  it("the sandbox image build reads its layers from the package root and the project layer from the working directory", () => {
    const built = spawnSync(
      "node",
      [factoryFile(".sandcastle/image/compose.mjs")],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(built.status, 0, built.stderr);
    assert.match(built.stdout, /project-layer-marker/);
    assert.match(built.stdout, /gitleaks/);
  });

  it("the project hooks load from the working directory", async () => {
    const hooks = await loadProjectHooks();
    assert.deepEqual(hooks.buildEnv?.(), { FROM: "project" });
  });

  it("the prompt baseline is the factory's and the slots and output are the project's", () => {
    assert.equal(BASELINE_DIR, factoryFile(".sandcastle/prompts"));
    renderAllPrompts();
    for (const name of PROMPT_NAMES) {
      const out = join(dir, ".sandcastle/rendered", `${name}-prompt.md`);
      assert.ok(existsSync(out), out);
      assert.equal(readFileSync(out, "utf8").includes("[[slot:"), false, name);
    }
  });
});
