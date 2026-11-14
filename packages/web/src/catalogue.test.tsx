import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Catalogue } from "./Catalogue.js";

const source = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

describe("component catalogue", () => {
  const html = renderToStaticMarkup(<Catalogue />);

  it("shows every component in every state", () => {
    for (const cls of [
      "btn btn--primary",
      'class="btn"',
      "btn btn--danger",
      "btn btn--compact",
      "btn btn--block",
      "disabled",
      'class="chip"',
      'aria-pressed="true"',
      'aria-pressed="false"',
      "filter-bar",
      "page-header",
      "empty-state",
      "stat-pill",
      'class="card',
    ])
      expect(html).toContain(cls);
  });

  it("shows the Ride readouts in every state", () => {
    for (const text of [
      "Power dial",
      "Readout tile",
      "Summary strip",
      "Current Lap card",
      "Laps card",
      "Current Lap · 2 of 3",
      "Hide",
      "Show 3 laps",
      "Target 225 W",
    ])
      expect(html).toContain(text);
  });

  it("is reached at #catalogue", () => {
    expect(source("main.tsx")).toContain('"#catalogue"');
  });
});

describe("screens use the catalogue", () => {
  const screens = [
    "WorkoutsScreen.tsx",
    "WorkoutLibrary.tsx",
    "WorkoutEditor.tsx",
    "PatternGallery.tsx",
    "PatternPanel.tsx",
    "StepPanel.tsx",
    "VisualBlocks.tsx",
    "TextNotation.tsx",
    "CalendarView.tsx",
    "PlanningCalendar.tsx",
    "calendarGuide.tsx",
    "SettingsScreen.tsx",
  ];
  it("has no raw button element or old button class names", () => {
    for (const f of screens) {
      const s = source(f);
      expect(s, f).not.toContain("<button");
      expect(s, f).not.toMatch(/btn-primary|btn-danger/);
    }
  });
});

describe("old button spellings", () => {
  it("are gone from every source file", () => {
    for (const f of ["tokens.css", "forms.css", "workouts.css"])
      expect(source(f), f).not.toMatch(/btn-primary|btn-danger|\.card button/);
  });
});

describe("catalogue Card and Section states", () => {
  const html = renderToStaticMarkup(<Catalogue />);
  it("shows selected, status, compact and the collapsible Section", () => {
    for (const cls of [
      "card--selected",
      "card--success",
      "card--danger",
      "card--compact",
      "<details",
      "<summary",
    ])
      expect(html).toContain(cls);
  });
});

describe("raw markup outside the catalogue", () => {
  const files = readdirSync(new URL(".", import.meta.url)).filter(
    (f) =>
      f.endsWith(".tsx") &&
      !f.endsWith(".test.tsx") &&
      f !== "components.tsx" &&
      f !== "Catalogue.tsx",
  );
  it.each(files)("%s has no raw card or raw danger button", (f) => {
    const s = source(f);
    expect(s).not.toMatch(
      /className=\{?["'`][^"'`]*(^|[\s"'`])card([\s"'`]|$)/,
    );
    expect(s).not.toMatch(/className=["'][^"']*\bcard["']/);
    expect(s).not.toMatch(/<button[^>]*(danger|btn)/);
    expect(s).not.toMatch(/<button\b[^>]*className=["'][^"']*\bdanger\b/);
  });
});
