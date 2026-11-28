import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  BASELINE_DIR,
  PROMPT_NAMES,
  renderAllPrompts,
  renderProjectPrompt,
  renderPrompt,
} from "../node_modules/@johndowen/software-factory/factory/.sandcastle/promptSlots.ts";

function fixtureProject(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "slots-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

describe("prompt baselines and project slots", () => {
  it("renders each prompt as the same instructions the agents got before slots", () => {
    for (const name of PROMPT_NAMES) {
      const before = readFileSync(
        `.sandcastle/fixtures/rendered/${name}-prompt.md`,
        "utf8",
      );
      assert.equal(renderProjectPrompt(name), before, name);
    }
  });

  it("writes each rendered prompt to the rendered folder", () => {
    const out = mkdtempSync(join(tmpdir(), "rendered-"));
    renderAllPrompts(BASELINE_DIR, ".sandcastle/project/prompts", out);
    for (const name of PROMPT_NAMES) {
      assert.equal(
        readFileSync(join(out, `${name}-prompt.md`), "utf8"),
        renderProjectPrompt(name),
      );
    }
  });

  it("fills only a named slot and stops on an unknown slot with one line naming it", () => {
    assert.throws(
      () => renderPrompt("plan", "a\n[[slot:x]]\nb", { y: "no" }),
      /^Error: prompt plan: unknown slot y$/,
    );
    const root = fixtureProject({
      "baseline/plan.md": "top\n[[slot:extra_rules]]\nbottom",
      "slots/plan/extra_rules.md": "rule one\n",
      "slots/plan/typo.md": "oops\n",
    });
    assert.throws(
      () =>
        renderProjectPrompt(
          "plan",
          join(root, "baseline"),
          join(root, "slots"),
        ),
      /^Error: prompt plan: unknown slot typo$/,
    );
  });

  it("does not let a project edit the baseline text", () => {
    const root = fixtureProject({
      "baseline/plan.md": "top\n[[slot:extra_rules]]\nbottom",
      "slots/plan/plan.md": "replacement baseline",
    });
    assert.throws(
      () =>
        renderProjectPrompt(
          "plan",
          join(root, "baseline"),
          join(root, "slots"),
        ),
      /unknown slot plan$/,
    );
    assert.match(readFileSync(join(root, "baseline/plan.md"), "utf8"), /^top/);
  });

  it("keeps every baseline prompt free of the Rider app, its Rider and its screens", () => {
    for (const name of PROMPT_NAMES) {
      const text = readFileSync(`${BASELINE_DIR}/${name}.md`, "utf8");
      assert.doesNotMatch(
        text,
        /\bRiders?\b|\bscreens?\b|browser-turbo-controller|spotify/i,
        name,
      );
    }
  });

  it("gives a second project with different slot content a different prompt from the same baseline", () => {
    const baseline = "Work.\n[[slot:standards]]\nDone.";
    const rider = renderPrompt("implement", baseline, { standards: "Read A" });
    const other = renderPrompt("implement", baseline, {
      standards: "Read the Python style guide",
    });
    assert.equal(rider, "Work.\nRead A\nDone.");
    assert.equal(other, "Work.\nRead the Python style guide\nDone.");
    assert.equal(renderPrompt("implement", baseline, {}), "Work.\nDone.");
  });
});
