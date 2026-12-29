import { QueryClientContext, useQuery } from "@tanstack/react-query";
import {
  MAP_ZONE_COLOURS,
  type RouteColouring,
  readOutdoorRide,
  routeColouring,
  ZONES,
} from "@turbo/core";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { storedRideQuery } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import type { RouteMapHandle } from "./routeMap.js";

const themeNow = (): "dark" | "light" =>
  document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";

function plainRoute(colouring: RouteColouring) {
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
  return { viewBox: `0 0 ${W} ${H}`, lines };
}

export function RideMap({ rideId }: { rideId: string }) {
  const client = useContext(QueryClientContext);
  if (!client) return null;
  return <RideMapInner rideId={rideId} />;
}

function RideMapInner({ rideId }: { rideId: string }) {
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
  const [failed, setFailed] = useState(false);
  const ride = useMemo(
    () => (query.data ? readOutdoorRide(query.data) : null),
    [query.data],
  );
  const colouring = useMemo(
    () => (ride ? routeColouring(ride, seconds) : null),
    [ride, seconds],
  );
  const shown = colouring !== null && colouring.bounds !== null;
  const latest = useRef(colouring);
  latest.current = colouring;
  const handle = useRef<RouteMapHandle | null>(null);
  useEffect(() => {
    const el = box.current;
    const first = latest.current;
    if (!shown || !el || !first || failed) return;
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
          () => {
            handle.current = null;
            setFailed(true);
          },
        );
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      handle.current?.stop();
      handle.current = null;
    };
  }, [shown, theme, failed]);
  useEffect(() => {
    if (colouring) handle.current?.recolour(colouring);
  }, [colouring]);
  if (!shown || !colouring) {
    if (query.data === undefined && auth !== "out" && !query.isError)
      return <div className="ride-map ride-map--waiting" aria-hidden="true" />;
    return null;
  }
  let zones: typeof ZONES | null = null;
  let keyLabel = "";
  if (colouring.by === "power") {
    zones = ZONES;
    keyLabel = "Power zones on the map";
  } else if (colouring.by === "heart rate") {
    zones = ZONES.slice(0, 5);
    keyLabel = "Heart-rate zones on the map";
  }
  const plain = failed ? plainRoute(colouring) : null;
  return (
    <section className="ride-map" aria-label="Route map">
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
      {failed && plain ? (
        <>
          <p role="status">
            The street map could not load, so the route is shown without
            streets.
          </p>
          <svg
            className="ride-map-plain"
            viewBox={plain.viewBox}
            role="img"
            aria-label="Route without streets"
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
        </>
      ) : (
        <>
          <div className="ride-map-box" ref={box} />
          <p className="ride-map-credit">
            OpenFreeMap © OpenMapTiles Data from OpenStreetMap
          </p>
        </>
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
