import type { Library } from "@turbo/core";

export type FirstRunScreen = "welcome" | "setup" | "app";

/** Which screen shows before the app proper: Welcome, the Profile steps, or neither. */
export function firstRunScreen(
  library: Pick<Library, "needsWelcome">,
  rerunSetup: boolean,
): FirstRunScreen {
  if (library.needsWelcome) return "welcome";
  return rerunSetup ? "setup" : "app";
}

/**
 * Store the Welcome choice so Welcome never returns. Resolves to whether the
 * Profile steps run next (Set me up) or the Rider goes straight to Home.
 */
export async function chooseWelcome(
  library: Pick<Library, "markWelcomed">,
  choice: "set-up" | "look-around",
): Promise<{ runSetup: boolean }> {
  await library.markWelcomed();
  return { runSetup: choice === "set-up" };
}
