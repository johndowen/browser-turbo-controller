// biome-ignore-all lint/suspicious/noTemplateCurlyInString: literal placeholder text, not an intended template string
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./workouts.css", import.meta.url), "utf8");
const source = readFileSync(
  new URL("./VisualBlocks.tsx", import.meta.url),
  "utf8",
);

describe("Visual mode Step blocks", () => {
  it("lays a Step out as one wrapping row with its actions inline", () => {
    expect(css).toMatch(
      /\.vb-block--step\s*{[^}]*display:\s*flex[^}]*flex-wrap:\s*wrap/,
    );
    expect(css).toMatch(
      /\.vb-block--step \.vb-fields\s*{[^}]*flex:\s*1 1 auto/,
    );
    expect(css).toMatch(
      /\.vb-block--step \.vb-actions\s*{[^}]*margin-top:\s*0/,
    );
  });

  it("keeps Select, fields and actions in keyboard order for Steps and repeat Steps", () => {
    const select = source.indexOf("{selectButton(at, name)}");
    const fields = source.indexOf("<StepBlock");
    const actions = source.indexOf("<Actions");
    expect(select).toBeGreaterThan(0);
    expect(fields).toBeGreaterThan(select);
    expect(actions).toBeGreaterThan(fields);
    expect(source.match(/vb-block vb-block--step/g)).toHaveLength(2);
  });

  it("keeps every action reachable with an accessible name, including Ramps and repeats", () => {
    for (const label of [
      "Move ${name} up",
      "Move ${name} down",
      "Duplicate ${name}",
      "Delete ${name}",
      "Repeat ${name}",
    ]) {
      expect(source).toContain(label);
    }
    expect(source).toContain('"Make steady" : "Make Ramp"');
    expect(source).toContain("Ungroup");
  });
});
