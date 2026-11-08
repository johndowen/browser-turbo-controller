import { Icon } from "./icons.js";
import { MENU_ITEMS, type Screen } from "./menu.js";
import "./bottomMenu.css";

/** Floating bottom menu. Native buttons, so the keyboard and the Remote (left/right, select) operate them. */
export function BottomMenu({
  current,
  onSelect,
}: {
  current: Screen;
  onSelect: (screen: Screen) => void;
}) {
  return (
    <nav className="bottom-menu" aria-label="Main">
      {MENU_ITEMS.map((item) => (
        <button
          key={item.screen}
          type="button"
          className="bottom-menu__item"
          aria-current={item.screen === current ? "page" : undefined}
          onClick={() => onSelect(item.screen)}
        >
          <Icon name={item.icon} />
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
