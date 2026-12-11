import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App.js";
import {
  MENU_ITEMS,
  SIDEBAR_ITEMS,
  START_SCREEN,
  screenFromPath,
  screenPath,
  showsResumeBanner,
} from "./menu.js";
import { initialOnboarding } from "./welcomeFlow.js";

const ORDER = ["Calendar", "Workouts", "Fitness", "Devices", "Settings"];

const firstRender = (path: string) => {
  vi.stubGlobal("window", {
    location: { search: "" },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    addEventListener() {},
    removeEventListener() {},
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("1211-S1 the app opens on the Calendar", () => {
  it("1211-S1 falls back to the Calendar at / and any path that is not a screen", () => {
    expect(screenFromPath("/")).toBe("calendar");
    expect(screenFromPath("/nowhere")).toBe("calendar");
  });
});

describe("1211-S2 Calendar is first in the menu", () => {
  it("1211-S2 bottom menu and sidebar list Calendar, Workouts, Fitness, Devices, Settings", () => {
    expect(MENU_ITEMS.map((i) => i.label)).toEqual(ORDER);
    expect(SIDEBAR_ITEMS.map((i) => i.label)).toEqual(ORDER);
  });
});

describe("1211-S3 the resume banner shows on the Calendar", () => {
  it("1211-S3 shows on Calendar and on Workouts, not on other screens", () => {
    expect(showsResumeBanner(screenFromPath("/"))).toBe(true);
    expect(showsResumeBanner("workouts")).toBe(true);
    expect(showsResumeBanner("fitness")).toBe(false);
    expect(showsResumeBanner("settings")).toBe(false);
  });
});

describe("1211-S8 the first render at / is never empty", () => {
  it("1211-S8 shows the Calendar heading, its loading state and the menu", () => {
    const html = firstRender("/");
    expect(html).toContain("Calendar");
    expect(html).toContain("screen-header__title");
    expect(html).toContain("Loading your Rides…");
    expect(html).toContain("Workouts");
  });
});

describe("1211-S9 Settings Back opens the Calendar", () => {
  it("1211-S9 the start screen is the Calendar", () => {
    expect(START_SCREEN).toBe("calendar");
  });
});

describe("1211-S4 first run opens the welcome dialog over the Calendar", () => {
  it("1211-S4 a new Rider is welcomed while the start screen is the Calendar", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    expect(initialOnboarding(library)).toBe("welcome");
    expect(screenFromPath("/")).toBe("calendar");
  });
});

describe("1211-S5 other screens open as before", () => {
  it("1211-S5 /workouts, /fitness, /devices and /settings open their own screen", () => {
    for (const s of ["workouts", "fitness", "devices", "settings"] as const) {
      expect(screenFromPath(screenPath(s))).toBe(s);
    }
  });
});

describe("1211-S6 Start a Ride opens Workouts", () => {
  it("1211-S6 the Workouts screen has its own path", () => {
    expect(screenPath("workouts")).toBe("/workouts");
    expect(screenFromPath("/workouts")).toBe("workouts");
  });
});
