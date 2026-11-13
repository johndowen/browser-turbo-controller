import { Icon, type IconName } from "./icons.js";
import { type Screen, SIDEBAR_ITEMS } from "./menu.js";
import "./sidebar.css";

/** The app mark: a small rounded square with the pulse icon. */
export function AppMark() {
  return (
    <span className="app-mark" aria-hidden="true">
      <Icon name="pulse" />
    </span>
  );
}

/** One row of the sidebar: an icon and a label; the current one is filled with an accent marker. */
export function SidebarItem({
  icon,
  label,
  current,
  onClick,
}: {
  icon: IconName;
  label: string;
  current?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="sidebar-item"
      aria-current={current ? "page" : undefined}
      onClick={onClick}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

/** Desktop navigation. Native buttons, so the keyboard and Remote operate them. Hidden on narrow screens, where the bottom menu shows. */
export function Sidebar({
  current,
  onSelect,
  onHelp,
}: {
  current: Screen | "help";
  onSelect: (screen: Screen) => void;
  onHelp: () => void;
}) {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <AppMark />
        <span className="sidebar__name">Workout player</span>
      </div>
      <nav className="sidebar__nav" aria-label="Main">
        <p className="sidebar__group">Training</p>
        {SIDEBAR_ITEMS.map((item) => (
          <SidebarItem
            key={item.screen}
            icon={item.icon}
            label={item.label}
            current={item.screen === current}
            onClick={() => onSelect(item.screen)}
          />
        ))}
      </nav>
      <div className="sidebar__foot">
        <SidebarItem
          icon="help"
          label="Help & support"
          current={current === "help"}
          onClick={onHelp}
        />
        <p className="sidebar__note">Ready for your next ride.</p>
      </div>
    </aside>
  );
}
