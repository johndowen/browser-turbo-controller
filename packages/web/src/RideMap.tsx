import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { readOutdoorRide, routeColouring, ZONES } from "@turbo/core";
import { useContext, useEffect, useRef, useState } from "react";
import { storedRideQuery } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";

const themeNow = (): "dark" | "light" =>
  document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";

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
  const ride = query.data ? readOutdoorRide(query.data) : null;
  const colouring = ride ? routeColouring(ride) : null;
  const shown = colouring !== null && colouring.bounds !== null;
  useEffect(() => {
    const el = box.current;
    if (!el || !colouring || colouring.bounds === null) return;
    let cancelled = false;
    let stop = () => {};
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-accent")
      .trim();
    import("./routeMap.js")
      .then((m) => {
        if (cancelled) return;
        stop = m.showRouteMap(el, colouring, theme, accent || "#4aa3a0");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop();
    };
  }, [colouring, theme]);
  if (!shown || !colouring) {
    if (query.data === undefined && auth !== "out" && !query.isError)
      return <div className="ride-map ride-map--waiting" aria-hidden="true" />;
    return null;
  }
  const zones =
    colouring.by === "power"
      ? ZONES
      : colouring.by === "heart rate"
        ? ZONES.slice(0, 5)
        : null;
  return (
    <section className="ride-map" aria-label="Route map">
      <div className="ride-map-box" ref={box} />
      <p className="ride-map-credit">
        OpenFreeMap © OpenMapTiles Data from OpenStreetMap
      </p>
      {zones ? (
        <ul
          className="ride-map-key"
          aria-label={
            colouring.by === "power"
              ? "Power zones on the map"
              : "Heart-rate zones on the map"
          }
        >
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
