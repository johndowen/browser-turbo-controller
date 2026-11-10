import type { Library } from "@turbo/core";

/** The onboarding popup's step: Welcome, or the Profile steps. */
export type OnboardingStep = "welcome" | "setup";

/** On first run Home opens with the Welcome popup over it; otherwise nothing opens. */
export function initialOnboarding(
  library: Pick<Library, "needsWelcome">,
): OnboardingStep | null {
  return library.needsWelcome ? "welcome" : null;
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

/**
 * Closing the popup by any route counts as "Look around first": Welcome does
 * not return. Nothing from unfinished Profile steps is saved.
 */
export async function closeOnboarding(
  library: Pick<Library, "markWelcomed" | "needsWelcome">,
): Promise<void> {
  if (library.needsWelcome) await library.markWelcomed();
}

/**
 * Whether Home's first-use hint shows: not under the popup, and not above the
 * new-Rider checklist until the Rider has finished or dismissed onboarding.
 */
export function homeHintHidden(state: {
  popupOpen: boolean;
  checklistShowing: boolean;
  welcomed: boolean;
}): boolean {
  return state.popupOpen || (state.checklistShowing && !state.welcomed);
}

/** Where Tab goes inside a dialog: wraps at both ends, and pulls stray focus in. */
export function trapTab<T>(
  focusable: readonly T[],
  active: T | null,
  shift: boolean,
): T | null {
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (first === undefined || last === undefined) return null;
  const at = active === null ? -1 : focusable.indexOf(active);
  if (at < 0) return shift ? last : first;
  if (shift && at === 0) return last;
  if (!shift && at === focusable.length - 1) return first;
  return null;
}
