import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "./components.js";
import { Icon } from "./icons.js";

export interface RideMusicDockProps {
  readonly barDock: "top" | "bottom";
  readonly playback: "playing" | "stopped" | null;
  readonly now: {
    readonly title: string | null;
    readonly artist: string | null;
  } | null;
  readonly musicOn: boolean;
  readonly disabled?: boolean;
  readonly startOpen?: boolean;
  readonly onPlay: () => void;
  readonly onPause: () => void;
  readonly onNextSong: () => void;
  readonly children: ReactNode;
}

function songLine(p: RideMusicDockProps): string {
  if (p.now)
    return `${p.now.title ?? "Song"} · ${p.now.artist ?? "Unknown artist"}`;
  return p.musicOn ? "No song playing" : "Music off";
}

function useClearBar(active: boolean, dock: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const node = dock.current;
    if (!active || !node) return;
    const measure = () =>
      node.style.setProperty(
        "--ride-dock-lift",
        `${document.querySelector<HTMLElement>(".control-bar--bottom")?.offsetHeight ?? 0}px`,
      );
    measure();
    window.addEventListener("resize", measure);
    const timer = window.setInterval(measure, 500);
    return () => {
      window.removeEventListener("resize", measure);
      window.clearInterval(timer);
    };
  }, [active, dock]);
}

export function RideMusicDock(p: RideMusicDockProps) {
  const [open, setOpen] = useState(p.startOpen ?? false);
  const dock = useRef<HTMLDivElement>(null);
  useClearBar(p.barDock === "bottom", dock);
  const stopped = p.playback === "stopped";
  return (
    <div className="ride-dock" ref={dock}>
      {open ? (
        <section className="ride-dock__panel" aria-label="Music and Coach">
          {p.children}
          <Button onClick={() => setOpen(false)}>Close</Button>
        </section>
      ) : null}
      <div className="ride-dock__pill">
        {p.playback ? (
          <Button
            className="ride-dock__btn"
            disabled={p.disabled}
            aria-label={stopped ? "Play music" : "Pause music"}
            onClick={stopped ? p.onPlay : p.onPause}
          >
            <Icon name={stopped ? "play" : "pause"} />
          </Button>
        ) : null}
        <button
          type="button"
          className="ride-dock__song"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {p.playback || p.musicOn ? songLine(p) : "Start music"}
        </button>
        {p.playback && !stopped ? (
          <Button
            className="ride-dock__btn"
            disabled={p.disabled}
            aria-label="Skip song"
            onClick={p.onNextSong}
          >
            <Icon name="skip" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
