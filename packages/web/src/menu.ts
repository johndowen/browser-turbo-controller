import type { IconName } from "./icons.js";

/** The screens the floating bottom menu switches between. The Ride screen is not one of them. */
export type Screen =
  | "workouts"
  | "calendar"
  | "fitness"
  | "history"
  | "devices"
  | "settings";

export interface MenuItem {
  readonly screen: Screen;
  readonly label: string;
  readonly icon: IconName;
}

/** In the order shown, left to right. */
export const MENU_ITEMS: readonly MenuItem[] = [
  { screen: "workouts", icon: "workouts", label: "Workouts" },
  { screen: "calendar", icon: "calendar", label: "Calendar" },
  { screen: "fitness", icon: "fitness", label: "Fitness" },
  { screen: "history", icon: "history", label: "History" },
  { screen: "devices", icon: "turbo", label: "Devices" },
  { screen: "settings", icon: "settings", label: "Settings" },
];

/** The menu shows on every screen except the Ride screen, and not during first-run setup. */
export const showsMenu = (state: { riding: boolean; settingUp: boolean }) =>
  !state.riding && !state.settingUp;
