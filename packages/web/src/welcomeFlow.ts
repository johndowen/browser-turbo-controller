import type { Library } from "@turbo/core";

export type OnboardingStep = "welcome" | "signin" | "setup";

export function initialOnboarding(
  library: Pick<Library, "needsWelcome">,
): OnboardingStep | null {
  return library.needsWelcome ? "welcome" : null;
}

export async function chooseWelcome(
  library: Pick<Library, "markWelcomed">,
  choice: "set-up" | "look-around" | "sign-in",
): Promise<{ runSetup: boolean }> {
  await library.markWelcomed();
  return { runSetup: choice === "set-up" };
}

export async function closeOnboarding(
  library: Pick<Library, "markWelcomed" | "needsWelcome">,
): Promise<void> {
  if (library.needsWelcome) await library.markWelcomed();
}

export const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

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
