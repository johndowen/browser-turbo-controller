import { Library, memoryLibraryStore, STARTER_WORKOUTS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Source, type View, WorkoutsScreen } from "./WorkoutsScreen.js";

const noop = () => undefined;
const render = (
  library: Library,
  source: Source = "all",
  view?: View,
  query = "",
) =>
  renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      initialSource={source}
      initialQuery={query}
      {...(view ? { initialView: view } : {})}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
    />,
  );

describe("Workouts screen", () => {
  it("lists Starter and own Workouts in one grid with graph, duration, Load and Main Zone chip", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib);
    expect(html).toMatch(/aria-pressed="true"[^>]*>All</);
    expect(html).toContain(">Starter<");
    expect(html).toContain(">Mine<");
    expect(html).toContain(STARTER_WORKOUTS[0]?.name);
    expect(html).toContain("My Tempo");
    expect(html).toContain("<svg");
    expect(html).toMatch(/\d+ min · Load \d+/);
    expect(html).toContain('class="chip"');
    expect(html).toContain("wk-grid");
  });

  it("Source Mine shows only the Rider's Workouts", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "mine");
    expect(html).toContain("My Tempo");
    expect(html).not.toContain(STARTER_WORKOUTS[0]?.name);
  });

  it("Source Starter shows only Starter Workouts", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "starter");
    expect(html).not.toContain("My Tempo");
    expect(html).toContain(STARTER_WORKOUTS[0]?.name);
  });

  it("an empty Mine offers a way back to every Workout", async () => {
    const html = render(
      await Library.open(memoryLibraryStore(), () => "id"),
      "mine",
    );
    expect(html).toContain("No Workouts of your own yet");
    expect(html).toContain("Show all Workouts");
  });

  it("does not show the builder", async () => {
    const html = render(await Library.open(memoryLibraryStore(), () => "id"));
    expect(html).not.toContain("Workout Library");
    expect(html).not.toContain('class="wk-name"');
  });
});

describe("Workouts search", () => {
  it("narrows the grid by name", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "all", undefined, "tempo");
    expect(html).toContain("My Tempo");
    expect(html).not.toContain(STARTER_WORKOUTS[0]?.name);
  });

  it("shows an empty state with a way out when nothing matches", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    const html = render(lib, "all", undefined, "zzzz-nothing");
    expect(html).toContain("No Workouts match");
    expect(html).toContain("Show all Workouts");
  });
});

describe("Workout detail", () => {
  it("a saved Workout has Ride as the one primary action, Edit and Duplicate secondary", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "mine", {
      kind: "detail",
      source: "saved",
      id: "w1",
    });
    expect(html.match(/btn--primary/g)).toHaveLength(1);
    expect(html).toMatch(/btn--primary[^>]*>Ride</);
    expect(html).toContain(">Edit<");
    expect(html).toContain(">Duplicate<");
    expect(html).toContain("Steps");
    expect(html).not.toContain('class="wk-name"');
  });

  it("a Starter Workout can be saved but has no Edit or Delete", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    const starter = STARTER_WORKOUTS[0];
    const html = render(lib, "starter", {
      kind: "detail",
      source: "starter",
      id: starter?.id ?? "",
    });
    expect(html).toContain("Save to My Library");
    expect(html).not.toContain(">Edit<");
    expect(html).not.toContain(">Delete<");
    expect(html).toMatch(/btn--primary[^>]*>Ride</);
  });

  it("saving a Starter Workout adds an editable copy to My Library", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "copy");
    const starter = STARTER_WORKOUTS[0];
    await lib.saveStarterWorkout(starter?.id ?? "");
    expect(render(lib, "mine")).toContain(starter?.name);
  });
});
