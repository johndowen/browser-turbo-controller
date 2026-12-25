import { Library, memoryLibraryStore, STARTER_WORKOUTS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CLEARED_FILTERS,
  type Source,
  type View,
  WorkoutsScreen,
} from "./WorkoutsScreen.js";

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
      accountWorkouts={library.workouts}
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
    expect(html).toContain("wk-zone-pill");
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
    expect(html).toContain("Save to Workout Library");
    expect(html).not.toContain(">Edit<");
    expect(html).not.toContain(">Delete<");
    expect(html).toMatch(/btn--primary[^>]*>Ride</);
  });

  it("saving a Starter Workout adds an editable copy to Workout Library", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "copy");
    const starter = STARTER_WORKOUTS[0];
    const html = renderToStaticMarkup(
      <WorkoutsScreen
        library={lib}
        accountWorkouts={[
          { id: "copy", name: starter?.name ?? "", text: starter?.text ?? "" },
        ]}
        ftp={200}
        initialSource="mine"
        initialQuery=""
        onChange={noop}
        onRide={noop}
        onOpenSettings={noop}
      />,
    );
    expect(html).toContain(starter?.name);
  });
});

describe("Workouts Type and Duration filters", () => {
  const renderF = (
    lib: Library,
    zone: string | null,
    band: string | null,
    source: Source = "all",
    query = "",
  ) =>
    renderToStaticMarkup(
      <WorkoutsScreen
        library={lib}
        accountWorkouts={lib.workouts}
        ftp={200}
        initialSource={source}
        initialQuery={query}
        initialZone={zone}
        initialBand={band}
        onChange={noop}
        onRide={noop}
        onOpenSettings={noop}
      />,
    );

  it("shows all seven Zones, each enabled because the Starter Workouts cover them", async () => {
    const html = renderF(
      await Library.open(memoryLibraryStore(), () => "w1"),
      null,
      null,
    );
    for (const n of [
      "Active recovery",
      "Endurance",
      "Tempo",
      "Threshold",
      "VO2max",
      "Anaerobic",
      "Neuromuscular",
    ])
      expect(html).toContain(`>${n}<`);
    expect(html).not.toMatch(/disabled=""[^>]*>Neuromuscular</);
    expect(html).not.toMatch(/disabled=""[^>]*>Endurance</);
  });

  it("a Zone shows only Workouts with that Main Zone", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("Zed Tempo", "Main\n-10m 80%");
    const html = renderF(lib, "Z3", null, "mine");
    expect(html).toContain("Zed Tempo");
    expect(renderF(lib, "Z5", null, "mine")).not.toContain("Zed Tempo");
  });

  it("A Rider can filter for Sweet Spot workouts", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    const html = renderF(lib, "SS", null, "starter");
    expect(html).toContain("Sweet Spot 4x10");
    expect(html).not.toContain("Threshold 2x20");
    expect(html).not.toContain("Ramp Test");
  });

  it("The Rider's own saved workouts keep the type they have today unless the Rider changes it", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("Zed Sweet", "Main\n-10m 90%");
    expect(renderF(lib, "Z3", null, "mine")).toContain("Zed Sweet");
    expect(renderF(lib, "SS", null, "mine")).not.toContain("Zed Sweet");
  });

  it("a Duration band shows only Workouts in that band", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("Zed Tempo", "Main\n-10m 80%");
    expect(renderF(lib, null, "under-30", "mine")).toContain("Zed Tempo");
    expect(renderF(lib, null, "over-120", "mine")).not.toContain("Zed Tempo");
  });

  it("Zone, Duration, Source and search combine", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("Zed Tempo", "Main\n-10m 80%");
    expect(renderF(lib, "Z3", "under-30", "mine", "zed")).toContain(
      "Zed Tempo",
    );
    expect(renderF(lib, "Z3", "under-30", "mine", "nope")).not.toContain(
      "Zed Tempo",
    );
    expect(renderF(lib, "Z3", "under-30", "starter", "zed")).not.toContain(
      "Zed Tempo",
    );
  });

  it("no match shows an empty state with Clear filters", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    const html = renderF(lib, "Z7", "over-120");
    expect(html).toContain("No Workouts match");
    expect(html).toContain("Clear filters");
  });
});

describe("Clear filters", () => {
  it("an empty combination offers Clear filters, and clearing restores every Workout", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("Zed Tempo", "Main\n-10m 80%");
    const empty = renderToStaticMarkup(
      <WorkoutsScreen
        library={lib}
        accountWorkouts={lib.workouts}
        ftp={200}
        initialSource="mine"
        initialZone="Z3"
        initialBand="over-120"
        onChange={noop}
        onRide={noop}
        onOpenSettings={noop}
      />,
    );
    expect(empty).toContain("No Workouts match");
    expect(empty).toContain("Clear filters");
    expect(empty).not.toContain("Zed Tempo");
    const cleared = renderToStaticMarkup(
      <WorkoutsScreen
        library={lib}
        accountWorkouts={lib.workouts}
        ftp={200}
        initialSource={CLEARED_FILTERS.source}
        initialQuery={CLEARED_FILTERS.query}
        initialZone={CLEARED_FILTERS.zone}
        initialBand={CLEARED_FILTERS.band}
        onChange={noop}
        onRide={noop}
        onOpenSettings={noop}
      />,
    );
    expect(cleared).toContain("Zed Tempo");
    for (const w of STARTER_WORKOUTS) expect(cleared).toContain(w.name);
  });
});

describe("Workouts redesign", () => {
  it("has no tagline, New Workout as a header icon, compact filters, library heading and FTP footnote", async () => {
    const html = render(await Library.open(memoryLibraryStore(), () => "w1"));
    expect(html).not.toContain("Find your next session.");
    expect(html).toContain('aria-label="New Workout"');
    expect(html).toContain('aria-label="Type"');
    expect(html).toContain('aria-label="Duration"');
    expect(html).toContain("Workout library");
    expect(html).toContain("Ready-made sessions · select a workout to explore");
    expect(html).toContain("Power profiles are relative to your FTP of 200 W.");
  });

  it("each card has a power profile with the FTP line, time labels and a Zone pill", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "w1");
    await lib.create("My Tempo", "Main\n-10m 80%");
    const html = render(lib, "mine");
    expect(html).toContain("power-profile");
    expect(html).toContain("FTP 200 W");
    expect(html).toContain(">0:00<");
    expect(html).toContain(">10:00<");
    expect(html).toContain('<span class="wk-zone-pill"');
    expect(html).toContain("Endurance");
  });
});

describe("Heart rate tag in the Library", () => {
  it("shows the Heart rate tag beside the Zone tag only on a Workout with a Heart-rate Step", async () => {
    const lib = await Library.open(
      memoryLibraryStore(),
      (() => {
        let n = 0;
        return () => `w${++n}`;
      })(),
    );
    await lib.create("Zed Steady", "-30m Z2 HR");
    await lib.create("Zed Power", "-30m 65%");
    const html = render(lib, "mine");
    expect(html.match(/wk-heart-rate-tag/g)).toHaveLength(1);
    expect(html).toContain("Heart rate</span>");
    expect(html).toContain('aria-label="Heart rate"');
  });
});

describe("Heart rate tag for Riders", () => {
  it("new Rider sees the Heart rate tag on exactly the four heart-rate Starter Workouts", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "s1");
    const html = render(lib, "starter");
    expect(html.match(/wk-heart-rate-tag/g)).toHaveLength(4);
  });
  it("new Rider sees each Starter Workout's purpose on its card", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "s2");
    const html = render(lib, "starter");
    expect(html).toContain("Builds the aerobic base.");
    expect(html).toContain("Researched VO2max builder.");
  });
  it("returning Rider sees the Heart rate tag on their own saved Heart-rate Workout", async () => {
    const lib = await Library.open(memoryLibraryStore(), () => "r1");
    await lib.create("Zed Steady", "-30m Z2 HR");
    const html = render(lib, "mine");
    expect(html).toContain("wk-heart-rate-tag");
  });
});
