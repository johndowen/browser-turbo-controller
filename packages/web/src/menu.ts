/** The screens the floating bottom menu switches between. The Ride screen is not one of them. */
export type Screen = "workouts" | "calendar" | "fitness" | "history" | "settings";

export interface MenuItem {
  readonly screen: Screen;
  readonly label: string;
}

/** In the order shown, left to right. */
export const MENU_ITEMS: readonly MenuItem[] = [
  { screen: "workouts", label: "Workouts" },
  { screen: "calendar", label: "Calendar" },
  { screen: "fitness", label: "Fitness" },
  { screen: "history", label: "History" },
  { screen: "settings", label: "Settings" },
];

/** The menu shows on every screen except the Ride screen, and not during first-run setup. */
export const showsMenu = (state: { riding: boolean; settingUp: boolean }) => !state.riding && !state.settingUp;
