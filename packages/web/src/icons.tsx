import type { ReactNode } from "react";

export type IconName =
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
  | "powerMeter"
  | "pulse"
  | "search"
  | "arrow-up-right"
  | "bluetooth"
  | "log"
  | "grip"
  | "info"
  | "warning"
  | "remote"
  | "menu"
  | "more"
  | "download"
  | "upload"
  | "external"
  | "open"
  | "user";

const PATHS: Record<IconName, ReactNode> = {
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1-4 4-6 8-6s7 2 8 6" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  more: <path d="M12 5h.01M12 12h.01M12 19h.01" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  upload: <path d="M12 16V5M7 9l5-5 5 5M5 20h14" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" />,
  open: <path d="M5 12h14M13 6l6 6-6 6" />,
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
  pulse: <path d="M3 12h3l2-6 4 12 3-9 2 3h4" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  "arrow-up-right": <path d="M7 17L17 7M9 7h8v8" />,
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
  bluetooth: <path d="M7 7l10 10-5 4V3l5 4L7 17" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  warning: <path d="M12 4l9 16H3zM12 10v4M12 17h.01" />,
  log: (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="2" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </>
  ),
  remote: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  powerMeter: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M13 6.5l-4 6h6l-4 6" />
    </>
  ),
};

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
