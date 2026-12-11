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

export const START_SCREEN: Screen = "calendar";

export const MENU_ITEMS: readonly MenuItem[] = [
  { screen: "calendar", icon: "calendar", label: "Calendar" },
  { screen: "workouts", icon: "workouts", label: "Workouts" },
  { screen: "fitness", icon: "fitness", label: "Fitness" },
  { screen: "devices", icon: "turbo", label: "Devices" },
  { screen: "settings", icon: "settings", label: "Settings" },
];

export const screenPath = (screen: Screen): string => `/${screen}`;

export const screenFromPath = (pathname: string): Screen =>
  MENU_ITEMS.find((item) => item.screen === pathname.split("/")[1])?.screen ??
  START_SCREEN;

export const showsResumeBanner = (screen: Screen): boolean =>
  screen === "calendar" || screen === "workouts";

export const showsMenu = (state: { riding: boolean }) => !state.riding;

export const sidebarDisabled = (state: { riding: boolean }) => state.riding;

export const SIDEBAR_ITEMS: readonly MenuItem[] = [
  { screen: "calendar", icon: "calendar", label: "Calendar" },
  { screen: "workouts", icon: "workouts", label: "Workouts" },
  { screen: "fitness", icon: "fitness", label: "Fitness" },
  { screen: "devices", icon: "turbo", label: "Devices" },
  { screen: "settings", icon: "settings", label: "Settings" },
];

const COLLAPSED_KEY = "sidebar-collapsed";

export function storedSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {}
}

export function sidebarCollapsed(state: {
  riding: boolean;
  preference: boolean;
  openedForRide: boolean;
}): boolean {
  return state.riding ? !state.openedForRide : state.preference;
}
