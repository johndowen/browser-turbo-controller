import type { ReactNode } from "react";

/** The one icon set: simple 24px line icons drawn inline, so nothing loads from a font or CDN. */
export type IconName =
  | "home"
  | "workouts"
  | "calendar"
  | "fitness"
  | "history"
  | "settings"
  | "play"
  | "pause"
  | "minus"
  | "plus"
  | "skip"
  | "lap"
  | "finish"
  | "trash"
  | "back"
  | "check"
  | "down"
  | "right"
  | "turbo"
  | "heart"
  | "powerMeter";

const PATHS: Record<IconName, ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  workouts: <path d="M3 12h3l2-6 4 12 3-9 2 3h4" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  fitness: <path d="M3 17l5-5 4 3 8-9M15 6h5v5" />,
  history: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </>
  ),
  play: <path d="M8 5.5v13l10-6.5z" />,
  pause: <path d="M9 5.5v13M15 5.5v13" />,
  minus: <path d="M5 12h14" />,
  plus: <path d="M12 5v14M5 12h14" />,
  skip: <path d="M6 6l8 6-8 6zM18 6v12" />,
  lap: <path d="M5 21V4M5 4h13l-3 4 3 4H5" />,
  finish: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13" />,
  back: <path d="M15 5l-7 7 7 7" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  down: <path d="M6 9l6 6 6-6" />,
  right: <path d="M9 6l6 6-6 6" />,
  turbo: (
    <>
      <circle cx="12" cy="9" r="5" />
      <circle cx="12" cy="9" r="1.5" />
      <path d="M7 21l2.5-7M17 21l-2.5-7M5 21h14" />
    </>
  ),
  heart: (
    <path d="M12 20s-8-4.9-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.1 12 20 12 20z" />
  ),
  powerMeter: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M13 6.5l-4 6h6l-4 6" />
    </>
  ),
};

/** Decorative: the button or heading beside it carries the name. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="1.25em"
      height="1.25em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** Helpful empty state: says what is missing and offers the next action. */
export function EmptyState({
  icon,
  title,
  children,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      <button type="button" className="btn btn-primary" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}
