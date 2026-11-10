import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PatternGallery } from "./PatternGallery.js";
import { BLANK_PLACEHOLDER } from "./WorkoutLibrary.js";

const gallery = (initialChoice?: "start" | "starter" | "pattern") =>
  renderToStaticMarkup(
    <PatternGallery
      onChoose={() => {}}
      onChooseStarter={() => {}}
      onBlank={() => {}}
      onCancel={() => {}}
      {...(initialChoice ? { initialChoice } : {})}
    />,
  );

describe("New Workout start point", () => {
  it("offers a Starter Workout, a Pattern or Blank", () => {
    const html = gallery();
    expect(html).toContain("Copy a Starter Workout");
    expect(html).toContain("Use a Pattern");
    expect(html).toContain("Blank");
  });
  it("lists Starter Workouts by Main Zone and Patterns", () => {
    expect(gallery("starter")).toContain("Active recovery");
    expect(gallery("pattern")).toContain("Back");
  });
  it("has a one-line placeholder for Blank", () => {
    expect(BLANK_PLACEHOLDER).not.toContain("\n");
  });
});
