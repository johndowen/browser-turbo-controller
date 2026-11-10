import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpScreen } from "./HelpScreen.js";
import { HELP_ENTRIES } from "./helpEntries.js";

describe("Help screen", () => {
  const html = renderToStaticMarkup(
    <HelpScreen onBack={() => undefined} onOpen={() => undefined} />,
  );
  it("has an entry for each of the six questions", () => {
    expect(HELP_ENTRIES).toHaveLength(6);
    for (const e of HELP_ENTRIES) expect(html).toContain(e.question);
  });
  it("each entry links to a screen", () => {
    expect(HELP_ENTRIES.map((e) => e.target)).toEqual([
      "workouts",
      "workouts",
      "workouts",
      "connections",
      "calendar",
      "calendar",
    ]);
    expect(html.match(/<button/g)).toHaveLength(7);
  });
  it("uses glossary words", () => {
    for (const w of ["Workout", "Ride", "Calendar", "Turbo", "Load"])
      expect(html).toContain(w);
  });
});
