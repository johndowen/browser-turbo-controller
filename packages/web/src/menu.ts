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

export const screenPath = (screen: Screen): string => `/${screen}`;

export const screenFromPath = (pathname: string): Screen =>
  MENU_ITEMS.find((item) => item.screen === pathname.split("/")[1])?.screen ??
  "workouts";

export const showsMenu = (state: { riding: boolean }) => !state.riding;

export const sidebarDisabled = (state: { riding: boolean }) => state.riding;

export const SIDEBAR_ITEMS: readonly MenuItem[] = [
  { screen: "workouts", icon: "workouts", label: "Workouts" },
  { screen: "calendar", icon: "calendar", label: "Calendar" },
  { screen: "fitness", icon: "fitness", label: "Fitness" },
  { screen: "devices", icon: "turbo", label: "Devices" },
  { screen: "settings", icon: "settings", label: "Settings" },
];
