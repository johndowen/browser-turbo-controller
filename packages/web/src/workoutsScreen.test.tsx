import { Library, memoryLibraryStore, STARTER_WORKOUTS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Tab, type View, WorkoutsScreen } from "./WorkoutsScreen.js";

const noop = () => undefined;
const render = (library: Library, tab: Tab = "browse", view?: View) =>
  renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      initialTab={tab}
      {...(view ? { initialView: view } : {})}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
    />,
  );

describe("Workouts screen", () => {
  it("opens on Browse with Starter Workouts by Main Zone, a length filter, duration and Load", async () => {
    const html = render(await Library.open(memoryLibraryStore(), () => "id"));
    expect(html).toMatch(/aria-pressed="true"[^>]*>Browse</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>My Library</);
    for (const zone of ["Active recovery", "Endurance"])
      expect(html).toContain(`<h2 class="wk-heading">${zone}</h2>`);
    for (const l of [30, 45, 60, 90]) expect(html).toContain(`>${l} min<`);
    expect(html).toContain(STARTER_WORKOUTS[0]?.name);
    expect(html).toMatch(/Load \d+/);
    expect(html).toContain("<svg");
  });

  it("does not show the builder", async () => {
    const html = render(await Library.open(memoryLibraryStore(), () => "id"));
    expect(html).not.toContain("Workout Library");
    expect(html).not.toContain('class="wk-name"');
  });
});

describe("My Library", () => {
  it("points an empty library to Browse", async () => {
    const html = render(
      await Library.open(memoryLibraryStore(), () => "id"),
      "library",
    );
    expect(html).toContain("No Workouts yet");
    expect(html).toContain("Browse Starter Workouts");
  });

  it("lists the Rider's Workouts with duration and Load", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "library");
    expect(html).toContain("My Tempo");
    expect(html).toContain("10 min");
    expect(html).not.toContain("No Workouts yet");
  });
});

describe("Workout detail", () => {
  it("a saved Workout has Ride as the one primary action, Edit and Duplicate secondary", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "library", {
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
    const html = render(lib, "browse", {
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
    expect(render(lib, "library")).toContain(starter?.name);
  });
});
