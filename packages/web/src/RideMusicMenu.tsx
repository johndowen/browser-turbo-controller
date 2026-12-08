import { type ReactNode, useState } from "react";
import { Button } from "./components.js";
import { Icon } from "./icons.js";

export interface RideMusicMenuProps {
  readonly musicOn: boolean;
  readonly startOpen?: boolean;
  readonly children: ReactNode;
}

export function RideMusicMenu({
  musicOn,
  startOpen = false,
  children,
}: RideMusicMenuProps) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="ride-music-menu">
      <Button
        className="ride-music-button"
        aria-label="Music"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="play" />
        <span aria-hidden="true">{musicOn ? "On" : "Off"}</span>
      </Button>
      {open ? (
        <section className="ride-music-panel" aria-label="Music and Coach">
          {children}
          <Button onClick={() => setOpen(false)}>Close</Button>
        </section>
      ) : null}
    </div>
  );
}
