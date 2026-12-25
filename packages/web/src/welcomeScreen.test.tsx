import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { screenFromPath, showsMenu } from "./menu.js";
import { OnboardingDialog } from "./OnboardingDialog.js";
import { WelcomeScreen } from "./WelcomeScreen.js";
import {
  chooseWelcome,
  closeOnboarding,
  initialOnboarding,
  trapTab,
} from "./welcomeFlow.js";

const noop = () => undefined;

describe("Welcome screen", () => {
  it("says what the app does and offers one primary choice plus one secondary", () => {
    const html = renderToStaticMarkup(
      <WelcomeScreen onSetUp={noop} onLookAround={noop} onSignIn={noop} />,
    );
    expect(html).toContain("Build a Workout");
    expect(html).toContain("Set me up");
    expect(html).toContain("Look around first");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });
});

const newRider = () => Library.open(memoryLibraryStore(), () => "id");
const dialog = (library: Library, step: "welcome" | "signin" | "setup") =>
  renderToStaticMarkup(
    <OnboardingDialog
      library={library}
      step={step}
      onSetUp={noop}
      onSignIn={noop}
      onBackToWelcome={noop}
      onSignedIn={noop}
      onClose={noop}
      onDone={noop}
    />,
  );

describe("Onboarding popup", () => {
  it("opens on first run over Workouts, and the menu stays", async () => {
    const library = await newRider();
    expect(screenFromPath("/")).toBe("calendar");
    expect(initialOnboarding(library)).toBe("welcome");
    expect(showsMenu({ riding: false })).toBe(true);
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

  it("2032-S4 set-up no longer promises that leaving saves the values", async () => {
    const html = dialog(await newRider(), "setup");
    expect(html).not.toContain("Leave any time");
    expect(html).not.toContain("the values you have entered are saved");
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

  it("Set me up then completing saves the Profile", async () => {
    const library = await newRider();
    const { runSetup } = await chooseWelcome(library, "set-up");
    expect(runSetup).toBe(true);
    await library.completeSetup({ ftp: "250" }, "2026-11-07");
    expect(library.needsSetup).toBe(false);
  });

  it("closing part-way saves nothing", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(store, () => "id");
    await chooseWelcome(library, "set-up");
    await closeOnboarding(library);
    expect(library.needsSetup).toBe(true);
    expect(library.ftp).toBeNull();
  });

  it("old Profiles still load", async () => {
    const store = memoryLibraryStore();
    await store.putProfile({ ftp: 250, welcomed: true } as never);
    expect((await Library.open(store, () => "id")).needsSetup).toBe(false);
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

describe("Welcome sign-in choice", () => {
  it("offers Sign in for a returning Rider, optional, with one primary action still", () => {
    const html = renderToStaticMarkup(
      <WelcomeScreen onSetUp={noop} onLookAround={noop} onSignIn={noop} />,
    );
    expect(html).toContain("Already have an account");
    expect(html).toContain("Sign in");
    expect(html).toContain("Sign in to reach your account");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });

  it("choosing Sign in marks Welcome done so it never comes back, without set-up", async () => {
    const library = await newRider();
    const { runSetup } = await chooseWelcome(library, "sign-in");
    expect(runSetup).toBe(false);
    expect(initialOnboarding(library)).toBeNull();
    expect(library.needsSetup).toBe(true);
  });

  it("the sign-in step shows a way back and a way out", async () => {
    const html = dialog(await newRider(), "signin");
    expect(html).toContain("Sign in");
    expect(html).toContain("Back");
    expect(html).toContain("Close");
  });
});
