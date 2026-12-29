import {
  MAP_ZONE_COLOURS,
  type RouteColouring,
  type RouteShapePoint,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { plainRoute } from "./RideMap.js";

const MAP_TRIES = 3;

const themeNow = (): "dark" | "light" =>
  document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";

function shapeColouring(points: readonly RouteShapePoint[]): RouteColouring {
  const stretches: RouteColouring["stretches"] = [];
  let last: RouteColouring["stretches"][number] | null = null;
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (!prev) return;
    const at: [number, number] = [p[0], p[1]];
    if (last && last.zone === p[2]) last.points.push(at);
    else {
      last = { zone: p[2], points: [[prev[0], prev[1]], at] };
      stretches.push(last);
    }
  });
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return {
    by: "none",
    stretches,
    bounds: [
      Math.min(...lngs),
      Math.min(...lats),
      Math.max(...lngs),
      Math.max(...lats),
    ],
  };
}

export function RouteShape({ points }: { points: readonly RouteShapePoint[] }) {
  const plain = plainRoute(shapeColouring(points), []);
  if (!plain) return null;
  return (
    <svg
      viewBox={plain.viewBox}
      className="calendar-route"
      role="img"
      aria-label="Route, coloured by Zone"
    >
      {plain.lines.map((l) => (
        <polyline
          key={l.key}
          points={l.points}
          fill="none"
          stroke={l.zone === null ? "#4aa3a0" : MAP_ZONE_COLOURS[l.zone]}
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

export function CardRouteMap({
  points,
}: {
  points: readonly RouteShapePoint[];
}) {
  const box = useRef<HTMLSpanElement>(null);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const [near, setNear] = useState(false);
  const [tries, setTries] = useState(0);
  const [theme, setTheme] = useState(themeNow);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(themeNow()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        if (e) setNear(e.isIntersecting);
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const failed = tries >= MAP_TRIES;
  useEffect(() => {
    const el = box.current;
    if (!near || !el || tries >= MAP_TRIES) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-accent")
      .trim();
    import("./routeMap.js")
      .then((m) => {
        if (cancelled) return;
        const handle = m.showRouteMap(
          el,
          shapeColouring(pointsRef.current),
          theme,
          accent || "#4aa3a0",
          [],
          () => {},
          () => {
            stop = null;
            setTries((t) => t + 1);
          },
          true,
        );
        stop = handle.stop;
      })
      .catch(() => setTries((t) => t + 1));
    return () => {
      cancelled = true;
      stop?.();
      stop = null;
    };
  }, [near, theme, tries]);
  if (failed) return <RouteShape points={points} />;
  return (
    <>
      <span className="calendar-card-map">
        <span
          ref={box}
          className="calendar-card-map-box"
          role="img"
          aria-label="Street map of the route, coloured by Zone"
        />
        <span className="calendar-card-map-credit">
          OpenFreeMap © OpenMapTiles Data from OpenStreetMap
        </span>
      </span>
    </>
  );
}
