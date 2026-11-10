import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./workouts.css", import.meta.url), "utf8");
const source = readFileSync(
  new URL("./WorkoutLibrary.tsx", import.meta.url),
  "utf8",
);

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

describe("Workouts toolbar for an unsaved Workout", () => {
  it("renders Duplicate, Export, Delete and Start ride only once saved", () => {
    const saved = source.indexOf("{saved ? (");
    for (const label of ["Duplicate", "Export", "Delete", "Start ride"]) {
      expect(source.indexOf(label, saved)).toBeGreaterThan(saved);
    }
    expect(source).not.toMatch(/disabled=\{!saved/);
  });

  it("keeps the order Save, Duplicate, Export, Delete, Start ride", () => {
    const at = [
      "Save\n",
      ">Duplicate<",
      "Export\n",
      ">Delete<",
      "Start ride\n",
    ].map((l) => source.indexOf(l));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("hides Unsaved changes on an untouched new Workout but keeps the name warning", () => {
    expect(source).toContain('draft.name.trim() === ""');
    expect(source).toMatch(
      /showUnsaved = dirty && \(saved !== undefined \|\| edited/,
    );
  });

  it("explains a missing FTP and links to Settings", () => {
    expect(source).toContain("Set your FTP in Settings");
    expect(source).toContain("onClick={onOpenSettings}");
  });
});
