import type { IconName } from "./icons.js";

export type Screen =
  | "workouts"
  | "calendar"
  | "fitness"
  | "devices"
  | "settings";

export interface MenuItem {
  readonly screen: Screen;
  readonly label: string;
  readonly icon: IconName;
}

export const MENU_ITEMS: readonly MenuItem[] = [
  { screen: "workouts", icon: "workouts", label: "Workouts" },
  { screen: "calendar", icon: "calendar", label: "Calendar" },
  { screen: "fitness", icon: "fitness", label: "Fitness" },
  { screen: "devices", icon: "turbo", label: "Devices" },
  { screen: "settings", icon: "settings", label: "Settings" },
];

export const showsMenu = (state: { riding: boolean }) => !state.riding;

/** The desktop sidebar's entries, in the order shown. Past Rides are the Calendar's List view. */
export const SIDEBAR_ITEMS: readonly MenuItem[] = [
  { screen: "workouts", icon: "workouts", label: "Workouts" },
  { screen: "calendar", icon: "calendar", label: "Calendar" },
  { screen: "fitness", icon: "fitness", label: "Fitness" },
  { screen: "devices", icon: "turbo", label: "Devices" },
  { screen: "settings", icon: "settings", label: "Settings" },
];
