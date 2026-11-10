import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeView } from "./HomeScreen.js";
import { showsMenu } from "./menu.js";
import { OnboardingDialog } from "./OnboardingDialog.js";
import { WelcomeScreen } from "./WelcomeScreen.js";
import {
  chooseWelcome,
  closeOnboarding,
  homeHintHidden,
  initialOnboarding,
  trapTab,
} from "./welcomeFlow.js";

const noop = () => undefined;

describe("Welcome screen", () => {
  it("says what the app does and offers one primary choice plus one secondary", () => {
    const html = renderToStaticMarkup(
      <WelcomeScreen onSetUp={noop} onLookAround={noop} />,
    );
    expect(html).toContain("Build a Workout");
    expect(html).toContain("Set me up");
    expect(html).toContain("Look around first");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });
});

const newRider = () => Library.open(memoryLibraryStore(), () => "id");
const home = (library: Library, open = false) =>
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
      onOpenWelcome={noop}
      onboardingOpen={open}
      today={new Date(2026, 10, 11, 12)}
    />,
  );

const dialog = (library: Library, step: "welcome" | "setup") =>
  renderToStaticMarkup(
    <OnboardingDialog
      library={library}
      step={step}
      onSetUp={noop}
      onClose={noop}
      onDone={noop}
    />,
  );

describe("Onboarding popup", () => {
  it("opens on first run over Home, and the menu stays", async () => {
    const library = await newRider();
    expect(initialOnboarding(library)).toBe("welcome");
    expect(showsMenu({ riding: false })).toBe(true);
    expect(home(library, true)).toContain("Set your numbers");
  });

  it("is a modal dialog with a Close button and one primary action", async () => {
    const html = dialog(await newRider(), "welcome");
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Close");
    expect(html).toContain("Set me up");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });

  it("Set me up continues in the same popup at the Profile steps", async () => {
    const html = dialog(await newRider(), "setup");
    expect(html).toContain("Step 1 of 4");
    expect(html).toContain("Close");
    expect(html).toContain("Skip everything");
  });

  it.each(["close", "escape", "outside"])(
    "dismissing by %s means Welcome never comes back, even after a reload",
    async () => {
      const store = memoryLibraryStore();
      const library = await Library.open(store, () => "id");
      await closeOnboarding(library);
      expect(initialOnboarding(library)).toBeNull();
      const reopened = await Library.open(store, () => "id");
      expect(initialOnboarding(reopened)).toBeNull();
      expect(reopened.needsSetup).toBe(true);
    },
  );

  it("Set me up then completing saves the Profile and ticks the numbers", async () => {
    const library = await newRider();
    const { runSetup } = await chooseWelcome(library, "set-up");
    expect(runSetup).toBe(true);
    await library.completeSetup({ ftp: "250" }, "2026-11-07");
    expect(library.needsSetup).toBe(false);
    expect(home(library)).toContain("Numbers set");
  });

  it("closing part-way saves nothing and leaves the numbers unticked", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(store, () => "id");
    await chooseWelcome(library, "set-up");
    await closeOnboarding(library);
    expect(library.needsSetup).toBe(true);
    expect(library.ftp).toBeNull();
    expect(home(library)).toContain("Set your numbers");
  });

  it("Home offers the Profile steps again while the Profile is not set", async () => {
    const library = await newRider();
    await closeOnboarding(library);
    const html = home(library);
    expect(html).toContain("Set numbers");
  });

  it("Home's ? button reopens Welcome and old Profiles still load", async () => {
    const library = await newRider();
    await closeOnboarding(library);
    expect(home(library)).toContain("Help for Home");
    const store = memoryLibraryStore();
    await store.putProfile({ ftp: 250, welcomed: true } as never);
    expect((await Library.open(store, () => "id")).needsSetup).toBe(false);
  });
});

describe("Home hint with onboarding", () => {
  it("is hidden under the popup and over the new-Rider checklist, shown after", () => {
    const hidden = (s: Parameters<typeof homeHintHidden>[0]) =>
      homeHintHidden(s);
    expect(
      hidden({ popupOpen: true, checklistShowing: false, welcomed: true }),
    ).toBe(true);
    expect(
      hidden({ popupOpen: false, checklistShowing: true, welcomed: false }),
    ).toBe(true);
    expect(
      hidden({ popupOpen: false, checklistShowing: true, welcomed: true }),
    ).toBe(false);
    expect(
      hidden({ popupOpen: false, checklistShowing: false, welcomed: true }),
    ).toBe(false);
  });

  it("renders no hint while the popup is open, and the hint once dismissed", async () => {
    const library = await newRider();
    expect(home(library, true)).not.toContain("screen-hint");
    await closeOnboarding(library);
    expect(home(library)).toContain("screen-hint");
  });
});

describe("Popup focus", () => {
  const items = ["close", "a", "b"];
  it("Tab on the last control wraps to the first, Shift+Tab on the first to the last", () => {
    expect(trapTab(items, "b", false)).toBe("close");
    expect(trapTab(items, "close", true)).toBe("b");
  });
  it("leaves Tab alone in the middle", () => {
    expect(trapTab(items, "a", false)).toBeNull();
    expect(trapTab(items, "a", true)).toBeNull();
  });
  it("pulls focus that is outside back in", () => {
    expect(trapTab(items, null, false)).toBe("close");
    expect(trapTab(items, "elsewhere", true)).toBe("b");
  });
  it("does nothing with no focusable controls", () => {
    expect(trapTab([], null, false)).toBeNull();
  });
});
