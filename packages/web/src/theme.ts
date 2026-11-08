import { resolveTheme, type Theme, type ThemeChoice } from "@turbo/core";

/** localStorage mirror of the Appearance choice, so the inline script in index.html can read it before first paint. */
export const THEME_STORAGE_KEY = "turbo-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";
export const META_COLOURS: Record<Theme, string> = {
  dark: "#0f1115",
  light: "#f6f7fa",
};

let stopWatching: (() => void) | null = null;

function show(choice: ThemeChoice, deviceIsDark: boolean): void {
  const theme = resolveTheme(choice, deviceIsDark);
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", META_COLOURS[theme]);
}

/** Shows the theme for a choice and remembers it. With System it follows the device while the app is open. */
export function applyTheme(choice: ThemeChoice): void {
  stopWatching?.();
  stopWatching = null;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage may be unavailable; the choice is still saved in the Profile.
  }
  const query = window.matchMedia(DARK_QUERY);
  show(choice, query.matches);
  if (choice === "system") {
    const onChange = (e: MediaQueryListEvent) => show("system", e.matches);
    query.addEventListener("change", onChange);
    stopWatching = () => query.removeEventListener("change", onChange);
  }
}
