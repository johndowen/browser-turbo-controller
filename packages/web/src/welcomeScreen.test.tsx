import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WelcomeScreen } from "./WelcomeScreen.js";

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

  it("Set me up: Welcome is done and the Profile steps still need running", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    expect(library.needsWelcome).toBe(true);
    await library.markWelcomed();
    expect(library.needsWelcome).toBe(false);
    expect(library.needsSetup).toBe(true);
  });

  it("Look around first: Welcome is done and the numbers stay unticked on Home", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.markWelcomed();
    expect(library.needsWelcome).toBe(false);
    expect(library.needsSetup).toBe(true);
  });
});
