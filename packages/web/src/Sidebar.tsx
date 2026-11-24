import { Icon, type IconName } from "./icons.js";
import { type Screen, SIDEBAR_ITEMS } from "./menu.js";
import "./sidebar.css";

export function AppMark() {
  return (
    <span className="app-mark" aria-hidden="true">
      <Icon name="pulse" />
    </span>
  );
}

export function SidebarItem({
  icon,
  label,
  current,
  disabled,
  onClick,
}: {
  icon: IconName;
  label: string;
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="sidebar-item"
      aria-current={current ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

export function Sidebar({
  current,
  onSelect,
  disabled = false,
  collapsed = false,
  onToggle,
}: {
  collapsed?: boolean;
  onToggle?: () => void;
  current: Screen | null;
  disabled?: boolean;
  onSelect: (screen: Screen) => void;
}) {
  return (
    <>
      {collapsed && onToggle ? (
        <button
          type="button"
          className="sidebar-reopen"
          aria-label="Show navigation"
          aria-expanded="false"
          onClick={onToggle}
        >
          <Icon name="right" />
        </button>
      ) : null}
      <aside className="sidebar" hidden={collapsed}>
        <div className="sidebar__brand">
          <AppMark />
          <span className="sidebar__name">Workout player</span>
          {onToggle ? (
            <button
              type="button"
              className="sidebar__collapse"
              aria-label="Hide navigation"
              aria-expanded="true"
              onClick={onToggle}
            >
              <Icon name="back" />
            </button>
          ) : null}
        </div>
        <nav className="sidebar__nav" aria-label="Main">
          <p className="sidebar__group">Training</p>
          {SIDEBAR_ITEMS.map((item) => (
            <SidebarItem
              key={item.screen}
              icon={item.icon}
              label={item.label}
              current={item.screen === current}
              disabled={disabled}
              onClick={() => onSelect(item.screen)}
            />
          ))}
        </nav>
        <div className="sidebar__foot">
          <p className="sidebar__note">Ready for your next ride.</p>
        </div>
      </aside>
    </>
  );
}
