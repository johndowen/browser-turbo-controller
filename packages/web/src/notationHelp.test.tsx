import { parseWorkoutModel } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkoutEditor } from "./WorkoutEditor.js";

const help = () =>
  renderToStaticMarkup(
    <WorkoutEditor
      text=""
      onTextChange={() => {}}
      ftp={200}
      mode="text"
      onModeChange={() => {}}
    />,
  );

const examples = (html: string) =>
  [...html.matchAll(/<code>(-[^<]*)<\/code>/g)].flatMap((m) =>
    m[1] === undefined ? [] : [m[1]],
  );

describe("Notation help for a Heart-rate Step", () => {
  it("shows a zone target", () => {
    expect(help()).toContain("<code>-60m Z2 HR</code>");
  });
  it("shows a percentage of Threshold Heart Rate", () => {
    expect(help()).toContain("<code>-40m 82-87% LTHR</code>");
  });
  it("shows a bpm target", () => {
    expect(help()).toContain("<code>-60m 140bpm</code>");
  });
  it("says a Heart-rate Step is steady and at least ten minutes long", () => {
    const html = help();
    expect(html).toContain("Heart-rate Step is steady");
    expect(html).toContain("at least ten minutes");
  });
  it("Every example in the notation help parses as a valid Workout", () => {
    const list = examples(help());
    expect(list.length).toBeGreaterThanOrEqual(6);
    for (const example of list) {
      const result = parseWorkoutModel(example, 170);
      expect(result.ok, example).toBe(true);
    }
  });
});

describe("Notation help for Riders", () => {
  it("new Rider with no Threshold Heart Rate sees the Heart-rate Step examples", () => {
    const html = help();
    expect(html).toContain("<code>-60m Z2 HR</code>");
    expect(html).toContain("<code>-60m 140bpm</code>");
  });
  it("returning Rider with a saved Workout sees the same Heart-rate Step help", () => {
    const html = renderToStaticMarkup(
      <WorkoutEditor
        text="-60m Z2 HR"
        onTextChange={() => {}}
        ftp={250}
        mode="text"
        onModeChange={() => {}}
      />,
    );
    expect(html).toContain("<code>-40m 82-87% LTHR</code>");
  });
});
