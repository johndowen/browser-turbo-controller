import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  atStartOfHistory,
  farFromThisWeek,
  keptScrollY,
  nextWeekCount,
  WEEK_CHUNK,
} from "./calendarWindow.js";
import { Button } from "./components.js";

function endNote(atStart: boolean, loading: boolean): string {
  if (atStart) return "That is the start of your history.";
  if (loading) return "Loading older weeks…";
  return "Older weeks load as you scroll.";
}

export function WeeksScroller<T extends { weekStart: string }>({
  weeks,
  coming = [],
  current,
  renderWeek,
  initialShown = WEEK_CHUNK,
  onShownChange,
}: {
  weeks: readonly T[];
  coming?: readonly T[] | undefined;
  current?: ReactNode;
  renderWeek: (week: T) => ReactNode;
  initialShown?: number | undefined;
  onShownChange?: ((shown: number) => void) | undefined;
}) {
  const [shown, setShown] = useState(initialShown);
  useEffect(() => {
    onShownChange?.(shown);
  }, [shown, onShownChange]);
  const [loading, setLoading] = useState(false);
  const [farBack, setFarBack] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const hasComing = coming.length > 0;
  const comingHeight = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: opens on this week once, when coming weeks exist
  useLayoutEffect(() => {
    if (hasComing) anchor.current?.scrollIntoView?.({ block: "start" });
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the coming weeks change, to keep this week in place
  useLayoutEffect(() => {
    const node = anchor.current;
    if (!node) return;
    const after = node.offsetTop;
    const before = comingHeight.current;
    comingHeight.current = after;
    if (before === after || typeof window.scrollTo !== "function") return;
    const top = node.getBoundingClientRect?.().top ?? 0;
    const y = keptScrollY(window.scrollY, top, before, after);
    if (y !== window.scrollY) window.scrollTo(0, y);
  }, [coming]);
  const total = weeks.length;
  const atStart = atStartOfHistory(shown, total);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` re-creates the observer so a sentinel still in view loads the next chunk
  useEffect(() => {
    const node = end.current;
    if (!node || atStart || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setLoading(true);
        requestAnimationFrame(() => {
          setShown((n) => nextWeekCount(n, total));
          setLoading(false);
        });
      },
      { rootMargin: "800px 0px" },
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [atStart, total, shown]);

  useEffect(() => {
    const onScroll = () =>
      setFarBack(
        farFromThisWeek(
          anchor.current?.getBoundingClientRect?.().top ?? 0,
          hasComing,
        ),
      );
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hasComing]);

  return (
    <div className="calendar-weeks">
      {coming.map((w) => renderWeek(w))}
      <div ref={anchor} className="calendar-weeks__anchor" />
      {current}
      {weeks.slice(0, shown).map((w) => renderWeek(w))}
      <div ref={end} className="calendar-weeks__end">
        <p className="calendar-weeks__note" role="status">
          {endNote(atStart, loading)}
        </p>
      </div>
      {farBack ? (
        <Button
          className="calendar-weeks__current"
          onClick={() =>
            anchor.current?.scrollIntoView?.({
              block: "start",
              behavior: "smooth",
            })
          }
        >
          Back to this week
        </Button>
      ) : null}
    </div>
  );
}
