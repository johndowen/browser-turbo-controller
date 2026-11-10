import {
  HINT_SCREENS,
  type HintScreen,
  Library,
  memoryLibraryStore,
  type Profile,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HINTS, ScreenHeader } from "./ScreenHeader.js";

const open = (store = memoryLibraryStore()) => Library.open(store, () => "id");
const header = (library: Library, screen: HintScreen) =>
  renderToStaticMarkup(
    <ScreenHeader library={library} screen={screen} title="T" />,
  );

describe("first-use hints", () => {
  it("each screen shows its hint on first visit, with a ? button", async () => {
    const library = await open();
    for (const screen of HINT_SCREENS) {
      const html = header(library, screen);
      expect(html).toContain(HINTS[screen].replace("'", "&#x27;"));
      expect(html).toContain("Help for T");
    }
  });

  it("an old Profile without hint state loads and shows hints", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ftp: 250, welcomed: true } as Profile);
    const library = await open(store);
    expect(header(library, "workouts")).toContain(HINTS.workouts);
    expect(library.needsSetup).toBe(false);
  });

  it("dismissing hides the hint and survives a reload", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.dismissHint("calendar");
    expect(header(library, "calendar")).not.toContain(HINTS.calendar);
    expect(header(library, "workouts")).toContain(HINTS.workouts);
    const reloaded = await open(store);
    expect(header(reloaded, "calendar")).not.toContain(HINTS.calendar);
  });

  it("? brings a dismissed hint back, also after a reload", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.dismissHint("fitness");
    await library.showHint("fitness");
    expect(header(library, "fitness")).toContain(HINTS.fitness);
    expect(header(await open(store), "fitness")).toContain(HINTS.fitness);
  });

  it("dismissing hints does not make a new Rider look set up", async () => {
    const store = memoryLibraryStore();
    const library = await open(store);
    await library.markWelcomed();
    await library.dismissHint("workouts");
    const reloaded = await open(store);
    expect(reloaded.needsSetup).toBe(true);
    expect(reloaded.needsWelcome).toBe(false);
  });
});
