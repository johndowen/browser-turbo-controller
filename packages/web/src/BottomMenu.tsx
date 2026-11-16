import { useEffect, useRef } from "react";
import { Icon } from "./icons.js";
import { MENU_ITEMS, type Screen } from "./menu.js";
import "./bottomMenu.css";

export function BottomMenu({
  current,
  onSelect,
}: {
  current: Screen;
  onSelect: (screen: Screen) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const update = () => {
      const { height } = nav.getBoundingClientRect();
      if (height > 0) {
        root.style.setProperty(
          "--menu-clearance",
          `calc(${height}px + 1.75rem)`,
        );
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--menu-clearance");
    };
  }, []);
  return (
    <nav ref={ref} className="bottom-menu" aria-label="Main">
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
