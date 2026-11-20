import { describe, expect, it } from "vitest";
import {
  addCue,
  changeCue,
  formatWorkoutModel,
  parseWorkoutModel,
  removeCue,
  setStepTalk,
  setWorkoutTalk,
  type WorkoutModel,
} from "./index.js";

const model = (text: string): WorkoutModel => {
  const r = parseWorkoutModel(text);
  if (!r.ok) throw new Error("bad");
  return r.model;
};
const at = { item: 0 };

describe("the builder edits the Coach's cues", () => {
  it("adds a cue that appears in the text", () => {
    const m = addCue(model("-10m 60%"), at);
    expect(formatWorkoutModel(m)).toContain('> start "Go!"');
  });
  it("changes a cue to a stock line later in the Step", () => {
    const m = changeCue(addCue(model("-10m 60%"), at), at, 0, {
      when: { kind: "before", seconds: 10 },
      say: { kind: "stock", line: "lastTen" },
    });
    expect(formatWorkoutModel(m)).toContain("> before 10s lastTen");
    expect(formatWorkoutModel(m)).not.toContain("Go!");
  });
  it("removes the cue and leaves no Coach line", () => {
    const m = removeCue(addCue(model("-10m 60%"), at), at, 0);
    expect(formatWorkoutModel(m)).toBe("\n-10m 60%\n".trimStart());
  });
  it("sets talkativeness for a Step and for the workout", () => {
    const m = setWorkoutTalk(
      setStepTalk(model("-10m 60%"), at, "chatty"),
      "quiet",
    );
    const text = formatWorkoutModel(m);
    expect(text).toContain("> talk quiet");
    expect(text).toContain("> talk chatty");
    expect(formatWorkoutModel(setWorkoutTalk(m, null))).not.toContain("quiet");
  });
  it("shows hand-typed cues in the model and keeps them through a round trip", () => {
    const typed = '-10m 60%\n> halfway "Halfway"\n';
    const m = model(typed);
    expect(m.items[0]?.kind === "step" && m.items[0].coach?.cues).toHaveLength(
      1,
    );
    expect(formatWorkoutModel(m)).toBe(typed);
  });
  it("new Rider with a plain workout adds a first cue and the text gains one Coach line", () => {
    const m = addCue(model("-10m 60%"), at);
    expect(
      formatWorkoutModel(m)
        .split("\n")
        .filter((l) => l.startsWith(">")),
    ).toHaveLength(1);
  });
  it("returning Rider reopens a saved workout, changes its cue and removes it", () => {
    const saved = '-10m 60%\n> halfway "Halfway"\n';
    const changed = changeCue(model(saved), at, 0, {
      when: { kind: "start" },
      say: { kind: "words", text: "Settle in" },
    });
    expect(formatWorkoutModel(changed)).toContain('> start "Settle in"');
    expect(formatWorkoutModel(removeCue(changed, at, 0))).toBe("-10m 60%\n");
  });
  it("edits a cue on a Step inside a repeat", () => {
    const m = addCue(model("3x\n-1m 100%\n-1m 50%"), { item: 0, inner: 1 });
    expect(formatWorkoutModel(m)).toBe(
      '3x\n-1m 100%\n-1m 50%\n> start "Go!"\n',
    );
  });
});
