import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./workouts.css", import.meta.url), "utf8");
const source = readFileSync(new URL("./WorkoutLibrary.tsx", import.meta.url), "utf8");

describe("Workouts toolbar layout", () => {
  it("stacks Name, then actions, then status, in keyboard order", () => {
    const name = source.indexOf('className="wk-name"');
    const actions = source.indexOf('className="wk-actions"');
    const status = source.indexOf("wk-status");
    expect(name).toBeGreaterThan(0);
    expect(actions).toBeGreaterThan(name);
    expect(status).toBeGreaterThan(actions);
    expect(css).toMatch(/\.wk-toolbar\s*{[^}]*flex-direction:\s*column/);
  });

  it("gives Name a full-width row and lets actions wrap", () => {
    expect(css).toMatch(/\.wk-name\s*{[^}]*width:\s*100%/);
    expect(css).toMatch(/\.wk-actions\s*{[^}]*flex-wrap:\s*wrap/);
  });
});
