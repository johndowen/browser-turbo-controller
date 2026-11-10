import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeView } from "./HomeScreen.js";
import { WelcomeScreen } from "./WelcomeScreen.js";
import { chooseWelcome, firstRunScreen } from "./welcomeFlow.js";

const noop = () => undefined;

describe("Welcome screen", () => {
  it("says what the app does and offers one primary choice plus one secondary", () => {
    const html = renderToStaticMarkup(
      <WelcomeScreen onSetUp={noop} onLookAround={noop} />,
    );
    expect(html).toContain("Build a Workout");
    expect(html).toContain("Set me up");
    expect(html).toContain("Look around first");
    expect(html.match(/btn-primary/g)).toHaveLength(1);
  });
});

const newRider = () => Library.open(memoryLibraryStore(), () => "id");
const home = (library: Library) =>
  renderToStaticMarkup(
    <HomeView
      library={library}
      rides={[]}
      turboUsed={false}
      interrupted={null}
      canResume
      onResume={noop}
      onDiscard={noop}
      onRide={noop}
      onSetNumbers={noop}
      today={new Date(2026, 10, 11, 12)}
    />,
  );

describe("Welcome choices", () => {
  it("Set me up runs the Profile steps, then lands on Home", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(store, () => "id");
    expect(firstRunScreen(library, false)).toBe("welcome");

    const { runSetup } = await chooseWelcome(library, "set-up");
    expect(firstRunScreen(library, runSetup)).toBe("setup");
    expect(library.needsSetup).toBe(true);

    await library.completeSetup({ ftp: "250" }, "2026-11-07");
    expect(firstRunScreen(library, false)).toBe("app");
    expect(home(library)).toContain("Numbers set");
    expect(library.needsSetup).toBe(false);
  });

  it("Look around first lands on Home with the checklist", async () => {
    const library = await newRider();
    const { runSetup } = await chooseWelcome(library, "look-around");
    expect(firstRunScreen(library, runSetup)).toBe("app");
    const html = home(library);
    expect(html).toContain("Set your numbers");
    expect(html).toContain("Pick a Starter Workout and ride it");
    expect(library.needsSetup).toBe(true);
  });

  it.each(["set-up", "look-around"] as const)(
    "shows on first run only: never again after %s, even on reload",
    async (choice) => {
      const store = memoryLibraryStore();
      const library = await Library.open(store, () => "id");
      expect(firstRunScreen(library, false)).toBe("welcome");
      await chooseWelcome(library, choice);
      const reopened = await Library.open(store, () => "id");
      expect(firstRunScreen(reopened, false)).not.toBe("welcome");
      expect(firstRunScreen(reopened, true)).not.toBe("welcome");
    },
  );
});
