import { QueryClientContext, useQuery } from "@tanstack/react-query";
import {
  MAP_ZONE_COLOURS,
  type RouteColouring,
  type RoutePoint,
  readOutdoorRide,
  routeColouring,
  routePoints,
  ZONES,
} from "@turbo/core";
import {
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { storedRideQuery } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import type { RouteMapHandle } from "./routeMap.js";

const themeNow = (): "dark" | "light" =>
  document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";

export function nearestIndex(values: readonly number[], at: number): number {
  let best = -1;
  let bestD = Number.POSITIVE_INFINITY;
  values.forEach((v, i) => {
    const d = Math.abs(v - at);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

export function plainRoute(
  colouring: RouteColouring,
  points: readonly RoutePoint[],
) {
  const b = colouring.bounds;
  if (!b) return null;
  const k = Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180);
  const w = Math.max((b[2] - b[0]) * k, 1e-9);
  const h = Math.max(b[3] - b[1], 1e-9);
  const scale = 900 / Math.max(w, h);
  const W = Math.round(w * scale) + 100;
  const H = Math.round(h * scale) + 100;
  const lines = colouring.stretches.map((s, i) => ({
    key: i,
    zone: s.zone,
    points: s.points
      .map(
        ([lng, lat]) =>
          `${(50 + (lng - b[0]) * k * scale).toFixed(1)},${(50 + (b[3] - lat) * scale).toFixed(1)}`,
      )
      .join(" "),
  }));
  const dots = points.map((p) => ({
    x: 50 + (p.lng - b[0]) * k * scale,
    y: 50 + (b[3] - p.lat) * scale,
  }));
  return { viewBox: `0 0 ${W} ${H}`, lines, dots };
}

type MapProps = {
  rideId: string;
  bar: ReactNode;
  onNoRoute: () => void;
  at: number | null;
  onPick: (at: number) => void;
  onPoints: (points: readonly RoutePoint[]) => void;
};

export function RideMap({
  rideId,
  bar,
  onNoRoute,
  at,
  onPick,
  onPoints,
}: MapProps) {
  const client = useContext(QueryClientContext);
  const noRoute = useRef(onNoRoute);
  noRoute.current = onNoRoute;
  useEffect(() => {
    if (!client) noRoute.current();
  }, [client]);
  if (!client) return <>{bar}</>;
  return (
    <RideMapInner
      rideId={rideId}
      bar={bar}
      onNoRoute={onNoRoute}
      at={at}
      onPick={onPick}
      onPoints={onPoints}
    />
  );
}

const MAP_TRIES = 3;

function RideMapInner({
  rideId,
  bar,
  onNoRoute,
  at,
  onPick,
  onPoints,
}: MapProps) {
  const { token, auth } = useAccountAuth();
  const query = useQuery({
    ...storedRideQuery(token ?? (async () => null), rideId),
    enabled: token !== null,
  });
  const box = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState(themeNow);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(themeNow()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  const [seconds, setSeconds] = useState<3 | 30>(3);
  const [tries, setTries] = useState(0);
  const failed = tries >= MAP_TRIES;
  const ride = useMemo(
    () => (query.data ? readOutdoorRide(query.data) : null),
    [query.data],
  );
  const colouring = useMemo(
    () => (ride ? routeColouring(ride, seconds) : null),
    [ride, seconds],
  );
  const points = useMemo(() => (ride ? routePoints(ride) : []), [ride]);
  const index =
    at === null
      ? -1
      : nearestIndex(
          points.map((p) => p.at),
          at,
        );
  const picked = index === -1 ? null : index;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  useEffect(() => {
    onPoints(points);
  }, [points, onPoints]);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const shown = colouring !== null && colouring.bounds !== null;
  const latest = useRef(colouring);
  latest.current = colouring;
  const handle = useRef<RouteMapHandle | null>(null);
  useEffect(() => {
    const el = box.current;
    const first = latest.current;
    if (!shown || !el || !first || tries >= MAP_TRIES) return;
    let cancelled = false;
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-accent")
      .trim();
    import("./routeMap.js")
      .then((m) => {
        if (cancelled) return;
        handle.current = m.showRouteMap(
          el,
          latest.current ?? first,
          theme,
          accent || "#4aa3a0",
          pointsRef.current,
          (i) => {
            const p = pointsRef.current[i];
            if (p) onPickRef.current(p.at);
          },
          () => {
            handle.current = null;
            setTries((t) => t + 1);
          },
        );
        const now = pickedRef.current;
        const p = now === null ? undefined : pointsRef.current[now];
        if (p) handle.current.mark(p);
      })
      .catch(() => setTries((t) => t + 1));
    return () => {
      cancelled = true;
      handle.current?.stop();
      handle.current = null;
    };
  }, [shown, theme, tries]);
  useEffect(() => {
    if (colouring) handle.current?.recolour(colouring);
  }, [colouring]);
  useEffect(() => {
    const p = picked === null ? undefined : points[picked];
    handle.current?.mark(p ?? null);
  }, [picked, points]);
  const waiting =
    !shown && query.data === undefined && auth !== "out" && !query.isError;
  const noRouteRef = useRef(onNoRoute);
  noRouteRef.current = onNoRoute;
  const none = !shown && !waiting;
  useEffect(() => {
    if (none) noRouteRef.current();
  }, [none]);
  if (waiting)
    return (
      <div className="ride-map-view">
        {bar}
        <div className="ride-map ride-map--waiting" aria-hidden="true" />
      </div>
    );
  if (!shown || !colouring) return <>{bar}</>;
  let zones: typeof ZONES | null = null;
  let keyLabel = "";
  if (colouring.by === "power") {
    zones = ZONES;
    keyLabel = "Power zones on the map";
  } else if (colouring.by === "heart rate") {
    zones = ZONES.slice(0, 5);
    keyLabel = "Heart-rate zones on the map";
  }
  const plain = failed ? plainRoute(colouring, points) : null;
  return (
    <section className="ride-map" aria-label="Route map">
      <div className="ride-map-view">
        {bar}
        {failed && plain ? (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the chart's slider is the keyboard way to pick a point
          <svg
            className="ride-map-plain"
            viewBox={plain.viewBox}
            role="img"
            aria-label="Route without streets"
            onClick={(e) => {
              const svg = e.currentTarget;
              const m = svg.getScreenCTM();
              if (!m || plain.dots.length === 0) return;
              const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                m.inverse(),
              );
              let best = 0;
              let bestD = Number.POSITIVE_INFINITY;
              plain.dots.forEach((d, i) => {
                const dist = (d.x - pt.x) ** 2 + (d.y - pt.y) ** 2;
                if (dist < bestD) {
                  bestD = dist;
                  best = i;
                }
              });
              const p = points[best];
              if (p) onPick(p.at);
            }}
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
            {picked !== null && plain.dots[picked] && (
              <circle
                className="ride-map-plain-marker"
                cx={plain.dots[picked].x}
                cy={plain.dots[picked].y}
                r="9"
                fill="#ffffff"
                stroke="#000000"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        ) : (
          <div className="ride-map-box" ref={box} />
        )}
        {colouring.by !== "none" && (
          <fieldset className="ride-map-average" aria-label="Average over">
            {([3, 30] as const).map((n) => (
              <button
                key={n}
                type="button"
                className="ride-map-average-button"
                aria-pressed={seconds === n}
                onClick={() => setSeconds(n)}
              >
                {`${n} s`}
              </button>
            ))}
          </fieldset>
        )}
      </div>
      {failed && plain ? (
        <>
          <p role="status">
            The street map could not load, so the route is shown without
            streets.
          </p>
          <button
            type="button"
            className="ride-map-retry"
            onClick={() => setTries(0)}
          >
            Try again
          </button>
        </>
      ) : (
        <p className="ride-map-credit">
          OpenFreeMap © OpenMapTiles Data from OpenStreetMap
        </p>
      )}
      {zones ? (
        <ul className="ride-map-key" aria-label={keyLabel}>
          {zones.map((z, i) => (
            <li key={z.id}>
              <span
                className={`ride-map-swatch ride-map-swatch-${i}`}
                aria-hidden="true"
              />
              {`${z.id} ${z.name}`}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No power or heart-rate zones for this Ride, so the route is one
          colour.
        </p>
      )}
    </section>
  );
}
