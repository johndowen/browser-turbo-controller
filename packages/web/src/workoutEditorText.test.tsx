import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkoutEditor } from "./WorkoutEditor.js";

const editor = (text: string) =>
  renderToStaticMarkup(
    <WorkoutEditor
      text={text}
      onTextChange={() => {}}
      ftp={200}
      mode="text"
      onModeChange={() => {}}
    />,
  );

describe("New Workout editor, Text mode", () => {
  it("shows a calm hint and no error on a blank draft", () => {
    const html = editor("");
    expect(html).not.toContain("Invalid Workout");
    expect(html).toContain("Your Workout graph appears here");
  });
  it("shows the error once the Rider has typed invalid text", () => {
    const html = editor("nonsense");
    expect(html).toContain("Invalid Workout");
    expect(html).toContain("Your Workout graph appears here");
  });
  it("shows the graph for valid Steps", () => {
    const html = editor("-10m 58%");
    expect(html).toContain("Valid Workout");
    expect(html).not.toContain("Your Workout graph appears here");
  });
});
