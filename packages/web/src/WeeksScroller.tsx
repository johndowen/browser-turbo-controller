import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  atStartOfHistory,
  FAR_BACK_PX,
  nextWeekCount,
  WEEK_CHUNK,
} from "./calendarWindow.js";
import { Button } from "./components.js";

export function WeeksScroller<T extends { weekStart: string }>({
  weeks,
  renderWeek,
}: {
  weeks: readonly T[];
  renderWeek: (week: T) => ReactNode;
}) {
  const [shown, setShown] = useState(WEEK_CHUNK);
  const [loading, setLoading] = useState(false);
  const [farBack, setFarBack] = useState(false);
  const end = useRef<HTMLDivElement>(null);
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
    const onScroll = () => setFarBack(window.scrollY > FAR_BACK_PX);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="calendar-weeks">
      {weeks.slice(0, shown).map((w) => renderWeek(w))}
      <div ref={end} className="calendar-weeks__end">
        {atStart ? (
          <p className="calendar-weeks__note" role="status">
            That is the start of your history.
          </p>
        ) : (
          <p className="calendar-weeks__note" role="status">
            {loading
              ? "Loading older weeks…"
              : "Older weeks load as you scroll."}
          </p>
        )}
      </div>
      {farBack ? (
        <Button
          className="calendar-weeks__current"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          Back to this week
        </Button>
      ) : null}
    </div>
  );
}
