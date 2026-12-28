import type { ReactNode, RefObject } from "react";
import { Icon } from "./icons.js";

export function CalendarMenu({
  menuRef,
  children,
}: {
  menuRef: RefObject<HTMLDetailsElement | null>;
  children: ReactNode;
}) {
  return (
    <details
      className="calendar-menu"
      ref={menuRef}
      onKeyDown={(e) => {
        const el = menuRef.current;
        if (e.key === "Escape" && el?.open) {
          el.open = false;
          el.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        aria-label="More actions"
        title="More actions"
        className="calendar-menu__summary"
      >
        <Icon name="more" />
      </summary>
      <div className="calendar-menu__panel">{children}</div>
    </details>
  );
}
