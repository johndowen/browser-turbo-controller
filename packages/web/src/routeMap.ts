import { type RouteColouring, type RoutePoint, ZONES } from "@turbo/core";
import {
  GeoJSONSource,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

setWorkerUrl(workerUrl);

const resolveColour = (colour: string): string => {
  const name = /^var\((--[\w-]+)\)$/.exec(colour)?.[1];
  if (!name) return colour;
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    colour
  );
};

const routeData = (colouring: RouteColouring, plainColour: string) => ({
  type: "FeatureCollection" as const,
  features: colouring.stretches.map((s) => ({
    type: "Feature" as const,
    properties: {
      colour:
        s.zone === null
          ? plainColour
          : resolveColour(ZONES[s.zone]?.colour ?? plainColour),
    },
    geometry: { type: "LineString" as const, coordinates: s.points },
  })),
});

export interface RouteMapHandle {
  recolour: (colouring: RouteColouring) => void;
  mark: (point: RoutePoint | null) => void;
  stop: () => void;
}

export function showRouteMap(
  container: HTMLElement,
  colouring: RouteColouring,
  theme: "dark" | "light",
  plainColour: string,
  points: readonly RoutePoint[],
  onPick: (index: number) => void,
  onFail: () => void,
  still = false,
): RouteMapHandle {
  const map = new MapLibreMap({
    container,
    style: `https://tiles.openfreemap.org/styles/${theme === "light" ? "positron" : "dark"}`,
    ...(colouring.bounds ? { bounds: colouring.bounds } : {}),
    fitBoundsOptions: {
      padding: still ? 24 : { top: 68, right: 24, bottom: 68, left: 24 },
      animate: false,
    },
    cooperativeGestures: !still,
    interactive: !still,
    attributionControl: false,
    dragRotate: false,
    touchPitch: false,
  });
  let styled = false;
  let latest = colouring;
  let removed = false;
  if (!still)
    map.addControl(
      new NavigationControl({ showCompass: false }),
      "bottom-left",
    );
  map.on("error", () => {
    if (styled || removed) return;
    removed = true;
    map.remove();
    onFail();
  });
  let marker: Marker | null = null;
  map.on("click", (e) => {
    let best = -1;
    let bestD = 22;
    points.forEach((p, i) => {
      const px = map.project([p.lng, p.lat]);
      const d = Math.hypot(px.x - e.point.x, px.y - e.point.y);
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0) onPick(best);
  });
  map.on("style.load", () => {
    styled = true;
  });
  map.on("load", () => {
    map.addSource("route", {
      type: "geojson",
      data: routeData(latest, plainColour),
    });
    map.addLayer({
      id: "route",
      type: "line",
      source: "route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "colour"], "line-width": 5 },
    });
  });
  return {
    mark: (point) => {
      if (removed) return;
      if (!point) {
        marker?.remove();
        marker = null;
        return;
      }
      if (!marker) {
        const el = document.createElement("div");
        el.className = "ride-map-marker";
        marker = new Marker({ element: el });
        marker.setLngLat([point.lng, point.lat]).addTo(map);
      } else marker.setLngLat([point.lng, point.lat]);
    },
    recolour: (next) => {
      latest = next;
      const source = map.getSource("route");
      if (source instanceof GeoJSONSource)
        source.setData(routeData(next, plainColour));
    },
    stop: () => {
      if (removed) return;
      removed = true;
      map.remove();
    },
  };
}
