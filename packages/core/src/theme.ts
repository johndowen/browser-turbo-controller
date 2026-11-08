/** The Rider's Appearance choice. System follows the device. */
export type ThemeChoice = "system" | "dark" | "light";
export type Theme = "dark" | "light";

export const THEME_CHOICES: readonly ThemeChoice[] = [
  "system",
  "dark",
  "light",
];
export const DEFAULT_THEME_CHOICE: ThemeChoice = "system";

export const isThemeChoice = (v: unknown): v is ThemeChoice =>
  THEME_CHOICES.includes(v as ThemeChoice);

/** The theme to show for a choice, given whether the device prefers dark. */
export function resolveTheme(
  choice: ThemeChoice,
  deviceIsDark: boolean,
): Theme {
  if (choice === "system") return deviceIsDark ? "dark" : "light";
  return choice;
}
