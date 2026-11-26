import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "./components.js";
import { Icon } from "./icons.js";
import {
  arrowStep,
  type ControlRect,
  clampPosition,
  clearOfControls,
  coversControl,
  DOCK_AVOIDS,
  type DockPosition,
  loadPosition,
  panelOpensAbove,
  savePosition,
} from "./musicDockPosition.js";

export interface RideMusicDockProps {
  readonly barDock: "top" | "bottom";
  readonly playback: "playing" | "stopped" | null;
  readonly now: {
    readonly title: string | null;
    readonly artist: string | null;
  } | null;
  readonly musicOn: boolean;
  readonly disabled?: boolean;
  readonly audioBlocked?: boolean;
  readonly onStartSound?: () => void;
  readonly startOpen?: boolean;
  readonly onPlay: () => void;
  readonly onPause: () => void;
  readonly onNextSong: () => void;
  readonly children: ReactNode;
}

function songLine(p: RideMusicDockProps): string {
  if (p.audioBlocked) return "Sound is blocked";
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

function controlRects(dock: HTMLElement | null): ControlRect[] {
  const out: ControlRect[] = [];
  const all = document.querySelectorAll(DOCK_AVOIDS);
  for (const el of all) {
    if (dock?.contains(el) || el.closest(".ride-live__chart")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  return out;
}

function useDockPosition(dock: RefObject<HTMLDivElement | null>) {
  const [pos, setPos] = useState<DockPosition | null>(loadPosition);
  const grab = useRef<DockPosition | null>(null);
  const bounds = () => {
    const r = dock.current?.getBoundingClientRect();
    return {
      width: r?.width ?? 0,
      height: r?.height ?? 0,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  };
  const place = (next: DockPosition, keep: boolean) => {
    const clamped = clampPosition(next, bounds());
    setPos(clamped);
    if (keep) savePosition(clamped);
  };
  useEffect(() => {
    const refit = () =>
      setPos((cur) => (cur ? clampPosition(cur, bounds()) : cur));
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  });
  const current = (): DockPosition => {
    const r = dock.current?.getBoundingClientRect();
    return pos ?? { x: r?.left ?? 0, y: r?.top ?? 0 };
  };
  const settle = (keep: boolean) => {
    const node = dock.current;
    const r = node?.getBoundingClientRect();
    if (!node || !r) return;
    const b = { ...bounds(), width: r.width, height: r.height };
    const at = { x: r.left, y: r.top };
    const controls = controlRects(node);
    if (!coversControl(at, b, controls)) return;
    const clear = clearOfControls(at, b, controls);
    if (clear.x === at.x && clear.y === at.y) return;
    setPos(clear);
    if (keep) savePosition(clear);
  };
  useEffect(() => {
    let queued = false;
    const run = () => {
      queued = false;
      if (!grab.current) settle(false);
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      queueMicrotask(run);
    };
    queue();
    const watcher = new MutationObserver(queue);
    watcher.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    window.addEventListener("resize", queue);
    window.addEventListener("scroll", queue, true);
    return () => {
      watcher.disconnect();
      window.removeEventListener("resize", queue);
      window.removeEventListener("scroll", queue, true);
    };
  });
  const handle = {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      const at = current();
      grab.current = { x: e.clientX - at.x, y: e.clientY - at.y };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      const g = grab.current;
      if (g) place({ x: e.clientX - g.x, y: e.clientY - g.y }, false);
    },
    onPointerUp() {
      if (!grab.current) return;
      grab.current = null;
      place(current(), true);
      queueMicrotask(() => settle(true));
    },
    onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
      const step = arrowStep(e.key);
      if (!step) return;
      e.preventDefault();
      const at = current();
      place({ x: at.x + step.x, y: at.y + step.y }, true);
    },
  };
  return { pos, handle };
}

export function RideMusicDock(p: RideMusicDockProps) {
  const [open, setOpen] = useState(p.startOpen ?? false);
  const dock = useRef<HTMLDivElement>(null);
  const { pos, handle } = useDockPosition(dock);
  const vh = typeof window === "undefined" ? 0 : window.innerHeight;
  const pillH = dock.current?.offsetHeight ?? 0;
  const above = panelOpensAbove(pos, pillH, vh);
  useClearBar(p.barDock === "bottom", dock);
  const stopped = p.playback === "stopped";
  const pillTop = pos?.y ?? dock.current?.getBoundingClientRect().top ?? 0;
  const room = Math.max(120, above ? pillTop - 16 : vh - pillTop - pillH - 16);
  useEffect(() => {
    const node = dock.current;
    if (!node) return;
    node.style.setProperty("--ride-dock-room", `${room}px`);
    if (pos) {
      node.style.setProperty("--ride-dock-x", `${pos.x}px`);
      node.style.setProperty("--ride-dock-y", `${pos.y}px`);
    }
  });
  return (
    <div
      className={`ride-dock ride-dock--${above ? "up" : "down"}`}
      ref={dock}
      data-placed={pos ? "yes" : "no"}
    >
      {open ? (
        <section className="ride-dock__panel" aria-label="Music and Coach">
          {p.children}
          <Button onClick={() => setOpen(false)}>Close</Button>
        </section>
      ) : null}
      <div className="ride-dock__pill">
        <button
          type="button"
          className="ride-dock__handle"
          aria-label="Move music player"
          {...handle}
        >
          <Icon name="grip" />
        </button>
        {p.playback && !p.audioBlocked ? (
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
        {p.audioBlocked ? (
          <Button
            className="ride-dock__btn"
            disabled={p.disabled}
            onClick={p.onStartSound}
          >
            Start sound
          </Button>
        ) : null}
        {p.playback && !stopped && !p.audioBlocked ? (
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
